/**
 * Resolves the public origin used for Flutterwave redirect callbacks.
 * Prefers NEXT_PUBLIC_APP_URL (the documented production setting) and only
 * falls back to the incoming request origin when it is not configured.
 */
export function resolveAppOrigin(requestUrl?: string | null): string | null {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '')
  if (configured) {
    try {
      const url = new URL(configured)
      if (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        url.hostname &&
        !url.username &&
        !url.password
      ) {
        return url.origin
      }
    } catch {
      // fall back to request origin below
    }
  }

  if (requestUrl) {
    try {
      const url = new URL(requestUrl)
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin
      }
    } catch {
      // ignore malformed request URL
    }
  }

  return null
}
