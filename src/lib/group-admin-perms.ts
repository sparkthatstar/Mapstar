import { db } from './db'

export interface GroupAdminPerms {
  allowMemberMessages: boolean
  allowMemberEdit: boolean
}

export const DEFAULT_GROUP_ADMIN_PERMS: GroupAdminPerms = {
  allowMemberMessages: true,
  allowMemberEdit: false,
}

const PERMS_CHANNEL_PREFIX = 'group-perms-'

export async function getGroupAdminPerms(groupId: string): Promise<GroupAdminPerms> {
  if (!groupId) return { ...DEFAULT_GROUP_ADMIN_PERMS }
  try {
    const row = await db.chatMessage.findFirst({
      where: {
        channelId: `${PERMS_CHANNEL_PREFIX}${groupId}`,
        content: { startsWith: '[GROUP_PERMS:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    if (row) {
      const m = row.content.match(/\[GROUP_PERMS:(.*?)\]/)
      if (m?.[1]) {
        const parsed = JSON.parse(m[1])
        return {
          allowMemberMessages:
            typeof parsed?.allowMemberMessages === 'boolean'
              ? parsed.allowMemberMessages
              : DEFAULT_GROUP_ADMIN_PERMS.allowMemberMessages,
          allowMemberEdit:
            typeof parsed?.allowMemberEdit === 'boolean'
              ? parsed.allowMemberEdit
              : DEFAULT_GROUP_ADMIN_PERMS.allowMemberEdit,
        }
      }
    }
  } catch {}
  return { ...DEFAULT_GROUP_ADMIN_PERMS }
}

export async function setGroupAdminPerms(
  groupId: string,
  actorUserId: string,
  perms: Partial<GroupAdminPerms>
): Promise<GroupAdminPerms> {
  const current = await getGroupAdminPerms(groupId)
  const next: GroupAdminPerms = {
    allowMemberMessages:
      typeof perms.allowMemberMessages === 'boolean' ? perms.allowMemberMessages : current.allowMemberMessages,
    allowMemberEdit:
      typeof perms.allowMemberEdit === 'boolean' ? perms.allowMemberEdit : current.allowMemberEdit,
  }
  await db.chatMessage.create({
    data: {
      channelId: `${PERMS_CHANNEL_PREFIX}${groupId}`,
      senderId: actorUserId,
      senderName: 'System',
      senderRole: 'MEMBER' as any,
      content: `[GROUP_PERMS:${JSON.stringify({
        ...next,
        updatedAt: new Date().toISOString(),
      })}]`,
    },
  })
  return next
}
