import { db } from '@/lib/db'
import { sendGroupNotifications } from '@/lib/group-notify'

const globalForReminders = globalThis as unknown as { __mapstarGroupReminderTick?: number }

function formatWhen(date: Date) {
  return date.toLocaleString('en-NG', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Finds group events whose reminder window has arrived and dispatches one
 * notification + push to members (respecting their group notification prefs).
 * Called opportunistically from group list/message polling; no cron required.
 */
export async function processDueEventReminders(groupIds?: string[]) {
  try {
    const now = Date.now()
    if (!groupIds && now - (globalForReminders.__mapstarGroupReminderTick || 0) < 20000) {
      return
    }
    globalForReminders.__mapstarGroupReminderTick = now

    const where: any = {
      reminderSentAt: null,
      startsAt: {
        gte: new Date(now - 3 * 60 * 60 * 1000),
        lte: new Date(now + 24 * 60 * 60 * 1000),
      },
    }
    if (groupIds && groupIds.length > 0) where.groupId = { in: groupIds }
    else if (Array.isArray(groupIds)) return

    const upcoming = await db.groupEvent.findMany({
      where,
      include: {
        group: { select: { id: true, name: true } },
      },
      take: 100,
    })
    const due = upcoming.filter((ev) => {
      const triggerAt = ev.startsAt.getTime() - Math.max(0, ev.reminderMinutes) * 60 * 1000
      return now >= triggerAt && ev.startsAt.getTime() >= now - 15 * 60 * 1000
    })
    for (const ev of due) {
      // Atomic claim prevents duplicate reminders across concurrent requests.
      const claimed = await db.groupEvent.updateMany({
        where: { id: ev.id, reminderSentAt: null },
        data: { reminderSentAt: new Date() },
      })
      if (claimed.count !== 1) continue
      await sendGroupNotifications({
        group: ev.group,
        type: 'REMINDER',
        title: `Reminder: ${ev.title}`,
        body: `${formatWhen(ev.startsAt)}${ev.location ? ` · ${ev.location}` : ''}`,
        data: { eventId: ev.id, messageId: ev.messageId },
        pushTitle: `⏰ Reminder: ${ev.title}`,
        pushBody: `${ev.group.name} · ${formatWhen(ev.startsAt)}`,
      })
    }
  } catch (err) {
    console.warn('[group-reminders] tick failed:', err)
  }
}
