// Mapstar Service Worker for Push & In-App Notifications + local caching
// (static assets cache-first; public listing APIs stale-while-revalidate).
// Mutable / user-specific APIs are always network-only so chat, calls,
// notifications and deals are never served stale or cached across accounts.
const CACHE_NAME = 'mapstar-sw-v7'
const RUNTIME_CACHE = 'mapstar-runtime-v7'
const API_CACHE = 'mapstar-api-v7'
const STATIC_ASSET_RE = /\.(?:js|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|otf|webp|avif|mp4|webm)$/i
const NETWORK_ONLY_API_PREFIXES = [
  '/api/auth',
  '/api/payments',
  '/api/admin',
  '/api/chat',
  '/api/groups',
  '/api/notifications',
  '/api/call',
  '/api/deals',
  '/api/saved-listings',
  '/api/wallets',
  '/api/privacy',
  '/api/reputation',
  '/api/reviews',
  '/api/verification',
  '/api/kyc',
  '/api/support',
  '/api/fees',
  '/api/native',
  '/api/turn-credentials',
  '/api/push-subscription',
  '/api/webhooks',
  '/api/storage',
  '/api/search',
]

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (k) =>
              k.startsWith('mapstar-') &&
              ![CACHE_NAME, RUNTIME_CACHE, API_CACHE].includes(k)
          )
          .map((k) => caches.delete(k))
      )
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return
  // Never cache mutable, auth, or user-specific API responses.
  if (NETWORK_ONLY_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return
  }

  const isStatic =
    url.pathname.startsWith('/_next/static/') || STATIC_ASSET_RE.test(url.pathname)
  if (isStatic) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE)
        const cached = await cache.match(req)
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).catch(() => {})
            return res
          })
          .catch(() => null)
        if (cached) return cached
        const net = await network
        return net || new Response('', { status: 504 })
      })()
    )
    return
  }

  if (url.pathname.startsWith('/api/')) {
    // Stale-while-revalidate for public read APIs (e.g. listings):
    // serve the locally cached response instantly, refresh in the background.
    // The API cache is purged on sign-out (see page updateUser).
    event.respondWith(
      (async () => {
        const cache = await caches.open(API_CACHE)
        const cached = await cache.match(req)
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).catch(() => {})
            return res
          })
          .catch(() => null)
        if (cached) return cached
        const net = await networkPromise
        if (net) return net
        return new Response(JSON.stringify({ error: 'You appear to be offline.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      })()
    )
    return
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches
            .open(RUNTIME_CACHE)
            .then((c) => c.put(req, copy))
            .catch(() => {})
          return res
        })
        .catch(async () => {
          const cache = await caches.open(RUNTIME_CACHE)
          return (
            (await cache.match(req)) ||
            (await cache.match('/')) ||
            new Response('', { status: 504 })
          )
        })
    )
  }
})

// Handle Push notifications from Web Push server
self.addEventListener('push', (event) => {
  let data = {
    title: 'Mapstar Notification',
    body: 'You have a new update on Mapstar',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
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

  // 1. Silent call dismissal (when caller hangs up before recipient answers)
  if (data.type === 'DISMISS_CALL' || data.type === 'CALL_ENDED') {
    const targetTag = data.callId ? `incoming-call-${data.callId}` : null
    event.waitUntil(
      self.registration.getNotifications().then((notifications) => {
        notifications.forEach((notif) => {
          if (!targetTag || notif.tag === targetTag || notif.tag.startsWith('incoming-call-')) {
            notif.close()
          }
        })
      })
    )
    // Also notify any open/backgrounded client tabs to stop ringing immediately
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        client.postMessage({
          type: 'DISMISS_CALL',
          callId: data.callId,
        })
      }
    })
    return
  }

  // 2. Incoming voice call: Full heads-up ringing alert with Answer / Decline buttons
  const isVoiceCall = data.isCall || data.type === 'INCOMING_CALL' || (data.callId && data.callId.startsWith('call_'))

  if (isVoiceCall) {
    const callerName = data.callerName || 'User'
    const targetCallId = data.callId || `call_${Date.now()}`
    const targetChannelId = data.channelId || ''

    // Android notification icons must be raster PNGs; never pass an SVG through.
    const pngIcon = data.icon && !String(data.icon).endsWith('.svg') ? data.icon : '/icon-192.png'
    const pngBadge = data.badge && !String(data.badge).endsWith('.svg') ? data.badge : '/icon-192.png'

    const callOptions = {
      body: data.body || `Incoming voice call from ${callerName}. Tap Answer to speak.`,
      icon: pngIcon,
      badge: pngBadge,
      tag: `incoming-call-${targetCallId}`,
      renotify: true,
      requireInteraction: true, // Keeps the incoming call pinned on the phone screen & lock screen!
      silent: false,
      vibrate: [600, 250, 600, 250, 600, 250, 600, 250, 600, 250, 600],
      data: {
        isCall: true,
        callId: targetCallId,
        callerName,
        video: Boolean(data.video),
        channelId: targetChannelId,
        url: `/?tab=chat&channelId=${encodeURIComponent(targetChannelId)}&callId=${encodeURIComponent(targetCallId)}`,
        answerUrl: `/?tab=chat&channelId=${encodeURIComponent(targetChannelId)}&callId=${encodeURIComponent(targetCallId)}&autoAnswer=true`,
      },
      actions: [
        { action: 'answer', title: '📞 Answer' },
        { action: 'decline', title: '❌ Decline' },
      ],
    }

    // Broadcast to any open or backgrounded Mapstar window so call UI pops up
    // immediately — included in waitUntil so the SW isn't killed mid-dispatch.
    const broadcast = self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          client.postMessage({
            type: 'INCOMING_CALL_ALERT',
            callId: targetCallId,
            callerName,
            video: Boolean(data.video),
            channelId: targetChannelId,
          })
        }
      })
      .catch(() => {})

    event.waitUntil(
      Promise.all([
        broadcast,
        self.registration.showNotification(
          data.title || `📞 Incoming Call: ${callerName}`,
          callOptions
        ),
      ])
    )
    return
  }

  // 3. Regular chat or system notification
  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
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
      icon: options?.icon || '/icon-192.png',
      badge: options?.badge || '/icon-192.png',
      vibrate: options?.vibrate || [200, 100, 200],
      data: options?.data || { url: '/?tab=chat' },
      tag: options?.tag || `mapstar-${Date.now()}`,
      renotify: true,
      actions: options?.actions || [
        { action: 'open', title: 'Open Message' }
      ],
    }
    event.waitUntil(self.registration.showNotification(title, notifOptions))
  }
})

// Handle Notification click (Tapping notification or action buttons on phone screen)
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const notifData = event.notification.data || {}
  const isCall = notifData.isCall || Boolean(notifData.callId)

  // A. User tapped "Decline" directly from phone notification
  if (event.action === 'decline' && notifData.callId) {
    event.waitUntil(
      fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject',
          callId: notifData.callId,
        }),
      }).catch(() => {})
    )
    return
  }

  // B. User tapped "Answer" or tapped the notification banner directly
  const targetUrl = event.action === 'answer'
    ? (notifData.answerUrl || notifData.url || '/?tab=chat')
    : (notifData.url || '/?tab=chat')

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window is already open, focus it and bring call directly to foreground
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client && targetUrl) {
            client.navigate(targetUrl)
          }
          client.postMessage({
            type: isCall ? 'INCOMING_CALL_ALERT' : 'NAVIGATE_CONVERSATION',
            callId: notifData.callId,
            callerName: notifData.callerName,
            video: Boolean(notifData.video),
            channelId: notifData.channelId,
            autoAnswer: event.action === 'answer',
            tab: notifData.tab || 'dms',
          })
          return
        }
      }
      // If no window is open, launch a new window directly to the call screen
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
    })
  )
})

// Chrome rotates/expires push subscriptions (e.g. after long inactivity).
// Without this handler the new subscription never reaches the server and
// outside-app ringing silently stops until the user reopens the app.
self.addEventListener('pushsubscriptionchange', (event) => {
  const applicationServerKey =
    event.oldSubscription?.options?.applicationServerKey
  event.waitUntil(
    (async () => {
      try {
        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        })
        // Server derives the user from the session cookie (same-origin fetch
        // carries it); if the session has expired it 401s and the app's
        // self-heal re-subscribe covers the user on next open.
        await fetch('/api/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        })
      } catch {}
    })()
  )
})
