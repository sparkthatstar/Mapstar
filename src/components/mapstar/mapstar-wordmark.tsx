'use client'

import * as React from 'react'

interface MapstarWordmarkProps {
  className?: string
  /** Accessible name. Defaults to "Mapstar". */
  label?: string
  /** "light" for navy headers, "dark" for white/light surfaces, "gold" for champagne lockups. */
  tone?: 'light' | 'dark' | 'gold'
}

/**
 * Mapstar logotype — heavy, condensed, italic techno lettering.
 *
 * The mark is set in Orbitron Black and sheared for the dynamic italics of the
 * brand sheet. textLength pins the word to a fixed width, so the fallback font
 * and the loaded webfont occupy exactly the same space. A gold north-star
 * spark closes the word and a soft extrusion keeps it feeling like metal.
 */
export default function MapstarWordmark({
  className = 'h-7 w-auto',
  label = 'Mapstar',
  tone = 'light',
}: MapstarWordmarkProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '')
  const inkId = `ms-ink-${uid}`
  const goldId = `ms-gold-${uid}`

  const inkStops =
    tone === 'dark'
      ? ['#0E2244', '#1E3C6E', '#2E5CCB']
      : tone === 'gold'
      ? ['#FFEFAF', '#E0BC43', '#B08A18']
      : ['#FFFFFF', '#F2F8FF', '#BACFF0']

  const starStops = tone === 'gold' ? ['#E2C45F', '#C29A20', '#8F6B0E'] : ['#FFF6C9', '#EFCE6A', '#C9A227']

  const depth = tone === 'dark' ? 'rgba(11,18,32,0.16)' : tone === 'gold' ? 'rgba(120,88,10,0.18)' : 'rgba(4,14,32,0.45)'

  const type = {
    x: 8,
    y: 103,
    fontFamily: 'var(--font-display), Orbitron, sans-serif',
    fontWeight: 900,
    fontSize: 118,
    letterSpacing: '-1',
  } as const

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 610 120"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
      fill="none"
    >
      <title>{label}</title>

      <defs>
        <linearGradient id={inkId} x1="0" y1="14" x2="0" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={inkStops[0]} />
          <stop offset="0.52" stopColor={inkStops[1]} />
          <stop offset="1" stopColor={inkStops[2]} />
        </linearGradient>
        <linearGradient id={goldId} x1="0" y1="0" x2="0" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={starStops[0]} />
          <stop offset="0.45" stopColor={starStops[1]} />
          <stop offset="1" stopColor={starStops[2]} />
        </linearGradient>
      </defs>

      <g transform="translate(16 0) skewX(-8)">
        {/* Extruded shadow gives the letters a thin machined depth */}
        <text
          {...type}
          textLength="540"
          lengthAdjust="spacingAndGlyphs"
          fill={depth}
          transform="translate(2.6 3.2)"
        >
          MAPSTAR
        </text>
        <text {...type} textLength="540" lengthAdjust="spacingAndGlyphs" fill={`url(#${inkId})`}>
          MAPSTAR
        </text>
      </g>

      {/* Signature: gold north-star spark closing the word */}
      <path
        transform="translate(575 17)"
        d="M0 -15L3.4 -3.4L15 0L3.4 3.4L0 15L-3.4 3.4L-15 0L-3.4 -3.4Z"
        fill={`url(#${goldId})`}
      />
    </svg>
  )
}

