'use client'

import { useCallback, useEffect, useRef } from 'react'

export const GLOBAL_REFRESH_EVENT = 'mapstar:global-refresh'
const REFRESH_INTERVAL_MS = 1000

/**
 * InvisibleAutoRefresh
 *
 * Renders an invisible, non-interactive <button> in the root layout and
 * triggers it every 1 second while the tab is visible and online.
 * Clicking the button dispatches `mapstar:global-refresh` so all mounted
 * Mapstar views stay synchronized with the database without full-page reloads
 * or UI flicker.
 */
export default function InvisibleAutoRefresh() {
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const lastTriggerAtRef = useRef<number>(0)

  const handleRefreshClick = useCallback(() => {
    if (typeof window === 'undefined') return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return

    const now = Date.now()
    // Guard against double-triggers within the same tick
    if (now - lastTriggerAtRef.current < 400) return
    lastTriggerAtRef.current = now

    window.dispatchEvent(
      new CustomEvent(GLOBAL_REFRESH_EVENT, {
        detail: { timestamp: now },
      })
    )
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const triggerButton = () => {
      if (document.visibilityState !== 'visible') return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      buttonRef.current?.click()
    }

    const timer = window.setInterval(triggerButton, REFRESH_INTERVAL_MS)

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerButton()
      }
    }

    window.addEventListener('focus', onVisibilityOrFocus)
    document.addEventListener('visibilitychange', onVisibilityOrFocus)
    window.addEventListener('online', onVisibilityOrFocus)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onVisibilityOrFocus)
      document.removeEventListener('visibilitychange', onVisibilityOrFocus)
      window.removeEventListener('online', onVisibilityOrFocus)
    }
  }, [])

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-hidden="true"
      tabIndex={-1}
      data-testid="invisible-auto-refresh"
      onClick={handleRefreshClick}
      className="fixed -left-[9999px] -top-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none select-none"
    />
  )
}
