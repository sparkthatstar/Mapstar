// Mapstar Service Worker for Push & In-App Notifications
const CACHE_NAME = 'mapstar-sw-v1'

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// Handle Push notifications from Web Push server
self.addEventListener('push', (event) => {
  let data = {
    title: 'Mapstar Notification',
    body: 'You have a new update on Mapstar',
    icon: '/icon.svg',
    badge: '/icon.svg',
    url: '/',
    tag: 'mapstar-general',
  }

  if (event.data) {
    try {
      const payload = event.data.json()
      data = { ...data, ...payload }
    } catch {
      data.body = event.data.text()
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icon.svg',
    badge: data.badge || '/icon.svg',
    vibrate: [200, 100, 200],
    data: {
      url: data.url || (data.channelId ? `/?tab=chat&channelId=${data.channelId}` : '/?tab=chat'),
      channelId: data.channelId,
      tab: data.tab || 'dms',
    },
    tag: data.tag || `mapstar-${data.channelId || 'notif'}`,
    renotify: true,
    actions: [
      { action: 'open', title: 'Open Message' }
    ],
  }

  event.waitUntil(self.registration.showNotification(data.title, options))
})

// Handle direct system notification requests from page context
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data
    const notifOptions = {
      body: options?.body || '',
      icon: options?.icon || '/icon.svg',
      badge: options?.badge || '/icon.svg',
      vibrate: options?.vibrate || [200, 100, 200],
      data: options?.data || { url: '/?tab=chat' },
      tag: options?.tag || `mapstar-${Date.now()}`,
      renotify: true,
      actions: [
        { action: 'open', title: 'Open Message' }
      ],
    }
    event.waitUntil(self.registration.showNotification(title, notifOptions))
  }
})

// Handle Notification click: focus existing window or open new one to target conversation
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = event.notification.data?.url || '/?tab=chat'
  const targetChannelId = event.notification.data?.channelId

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window is already open, focus it and navigate to target conversation
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client && targetUrl) {
            client.navigate(targetUrl)
          }
          if (targetChannelId) {
            client.postMessage({
              type: 'NAVIGATE_CONVERSATION',
              channelId: targetChannelId,
              tab: event.notification.data?.tab || 'dms',
            })
          }
          return
        }
      }
      // If no window is open, open a new window to the chat
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
    })
  )
})
