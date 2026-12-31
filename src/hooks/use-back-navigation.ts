'use client'

import { useEffect, useRef } from 'react'

interface BackStackEntry {
  id: string
  onClose: () => void
}

const backStack: BackStackEntry[] = []
let listenerAttached = false
let nextEntryId = 1

function handleGlobalPopState() {
  if (backStack.length === 0) return
  const stateDepth = Number(window.history.state?.mapstarBackStackDepth ?? 0)
  while (backStack.length > stateDepth && backStack.length > 0) {
    const top = backStack.pop()
    if (top) {
      top.onClose()
    }
  }
}

function ensurePopStateListener() {
  if (typeof window === 'undefined' || listenerAttached) return
  listenerAttached = true
  window.addEventListener('popstate', handleGlobalPopState)
}

export function getActiveBackStackDepth(): number {
  return backStack.length
}

/**
 * useBackNavigation
 *
 * Registers an overlay, modal, lightbox, or sub-view with the browser's
 * history stack so that pressing the phone's hardware/gesture back button
 * (or browser back button) closes the topmost layer and returns the user
 * to the exact previous view.
 */
export function useBackNavigation(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const entryIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    ensurePopStateListener()

    if (!isOpen) {
      // If closed programmatically/via UI button while still on the stack,
      // remove from stack and pop the synthetic history entry.
      if (entryIdRef.current) {
        const idx = backStack.findIndex((e) => e.id === entryIdRef.current)
        entryIdRef.current = null
        if (idx !== -1) {
          const isTop = idx === backStack.length - 1
          backStack.splice(idx, 1)
          if (isTop) {
            window.history.back()
          }
        }
      }
      return
    }

    const id = `mapstar-back-${nextEntryId++}`
    entryIdRef.current = id
    backStack.push({
      id,
      onClose: () => {
        // Already popped by handleGlobalPopState; clear ref before calling onClose
        // so the cleanup/effect doesn't call history.back() a second time.
        entryIdRef.current = null
        onCloseRef.current()
      },
    })

    const nextDepth = backStack.length
    try {
      window.history.pushState(
        {
          ...(window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {}),
          mapstarBackStackDepth: nextDepth,
        },
        '',
        window.location.href
      )
    } catch {}

    return () => {
      if (!entryIdRef.current) return
      const idx = backStack.findIndex((e) => e.id === entryIdRef.current)
      entryIdRef.current = null
      if (idx !== -1) {
        const isTop = idx === backStack.length - 1
        backStack.splice(idx, 1)
        if (isTop) {
          try {
            window.history.back()
          } catch {}
        }
      }
    }
  }, [isOpen])
}
