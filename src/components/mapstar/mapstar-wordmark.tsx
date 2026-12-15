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
 * "Mapstar Meridian" — a one-off logotype drawn by hand as geometric outlines.
 *
 * It is deliberately not a system or web font: no font file to download, no
 * FOUT, and the exact same shapes render on every device. The letterforms use
 * a 68-unit cap height with 45° chamfered turns, flat-topped A's and an
 * angular S; a gold four-point spark closes the word like a north star.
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
      ? ['#EBD384', '#C9A227', '#A9821A']
      : ['#FFFFFF', '#EDF4FF', '#C2D8FF']

  const starStops = tone === 'gold' ? ['#E2C45F', '#C29A20', '#8F6B0E'] : ['#FFF6C9', '#EFCE6A', '#C9A227']

  const A = (x: number) => (
    <g transform={`translate(${x} 0)`}>
      <path d="M6 104L26 36H38L58 104" />
      <path d="M18 80H46" />
    </g>
  )

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-4 0 568 114"
      width="560"
      height="114"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
      fill="none"
    >
      <title>{label}</title>

      <defs>
        <linearGradient id={inkId} x1="0" y1="20" x2="0" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={inkStops[0]} />
          <stop offset="0.55" stopColor={inkStops[1]} />
          <stop offset="1" stopColor={inkStops[2]} />
        </linearGradient>
        <linearGradient id={goldId} x1="0" y1="8" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={starStops[0]} />
          <stop offset="0.45" stopColor={starStops[1]} />
          <stop offset="1" stopColor={starStops[2]} />
        </linearGradient>
      </defs>

      <g
        stroke={`url(#${inkId})`}
        strokeWidth="12.6"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        fill="none"
      >
        {/* M — twin peaks with a sharp valley */}
        <path d="M6 104V36L32 70L58 36V104" />

        {/* A */}
        {A(82)}

        {/* P — squared, chamfered bowl */}
        <g transform="translate(160 0)">
          <path d="M8 104V36H40L52 48V58L40 70H8" />
        </g>

        {/* S — angular compass line */}
        <g transform="translate(234 0)">
          <path d="M50 40H24L10 52V58L22 70H38L50 82V88L38 100H10" />
        </g>

        {/* T — weighted, extended shoulders */}
        <g transform="translate(306 0)">
          <path d="M4 40H60M32 40V104" />
        </g>

        {/* A */}
        {A(382)}

        {/* R */}
        <g transform="translate(460 0)">
          <path d="M8 104V36H40L52 48V58L40 70H8" />
          <path d="M40 70L56 104" />
        </g>
      </g>

      {/* Signature: gold north-star spark closing the word */}
      <path
        transform="translate(541 22)"
        d="M0 -17L3.8 -3.8L17 0L3.8 3.8L0 17L-3.8 3.8L-17 0L-3.8 -3.8Z"
        fill={`url(#${goldId})`}
      />
    </svg>
  )
}
