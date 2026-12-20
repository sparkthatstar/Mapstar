'use client'

import { useEffect, useState } from 'react'

/**
 * Mapstar Smart Search rotating placeholder.
 * Purely visual (aria-hidden, pointer-events-none): the text never becomes
 * the input value and never triggers a search. Rotates every ~3s with a
 * soft fade/slide (see .smart-placeholder-in in globals.css), pauses while
 * the field is focused or non-empty (parent controls `active`), and stays
 * static under prefers-reduced-motion.
 */
const EXAMPLES = [
  'Describe what you want...',
  "Search 'Find a fairly used chair'...",
  "Search '3-bedroom house in Enugu'...",
  "Search 'Toyota Camry below \u20A615 million'...",
  "Search 'Abeg, find me land in Lagos'...",
  "Search 'A black SUV around me'...",
  "Search 'Samsung phone under \u20A6300k'...",
  "Search 'Modern apartment with parking'...",
] as const

export default function SmartSearchPlaceholder({ active }: { active: boolean }) {
  const [index, setIndex] = useState(0)
  const [reducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    if (!active || reducedMotion) return
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % EXAMPLES.length)
    }, 3000)
    return () => clearInterval(timer)
  }, [active, reducedMotion])

  if (!active) return null

  const text = EXAMPLES[index]
  const isIntro = index === 0
  const rest = isIntro ? '' : text.slice(text.indexOf(' ') + 1)

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-12 right-3 flex items-center overflow-hidden"
    >
      <span key={index} className="smart-placeholder-in truncate text-[14px]">
        {isIntro ? (
          <span className="text-[#5F7291] dark:text-[#93A7C4]">Describe what you want...</span>
        ) : (
          <>
            <span className="font-semibold text-[#A9821A] dark:text-[#E4C35A]">Search</span>{' '}
            <span className="text-[#2A54BF] dark:text-[#6E9BF8]">{rest}</span>
          </>
        )}
      </span>
    </span>
  )
}
