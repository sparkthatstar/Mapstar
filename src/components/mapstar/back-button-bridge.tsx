'use client'

import { useEffect } from 'react'
import { getActiveBackStackDepth } from '@/hooks/use-back-navigation'

/**
 * BackButtonBridge
 *
 * Bridges the Capacitor Android hardware/gesture back button to browser
 * history (`window.history.back()`), ensuring that overlays, lightboxes,
 * tabs, and sub-pages navigate back to the previous screen before exiting.
 */
export default function BackButtonBridge() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const cap = (window as any).Capacitor
    const capApp = cap?.Plugins?.App
    if (!cap?.isNativePlatform?.() || !capApp?.addListener) return

    let handle: { remove?: () => Promise<void> | void } | null = null
    let cancelled = false

    Promise.resolve(
      capApp.addListener('backButton', () => {
        const hasOverlay = getActiveBackStackDepth() > 0
        const hasTabParam = new URLSearchParams(window.location.search).has('tab')
        const isSubRoute = window.location.pathname !== '/'

        if (hasOverlay || hasTabParam || isSubRoute) {
          window.history.back()
          return
        }
        // Already on the home listings page with no overlays: stay on home page.
      })
    )
      .then((listenerHandle) => {
        if (cancelled) {
          listenerHandle?.remove?.()
        } else {
          handle = listenerHandle
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
      try {
        handle?.remove?.()
      } catch {}
    }
  }, [])

  return null
}
