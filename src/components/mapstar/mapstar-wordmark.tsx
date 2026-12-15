'use client'

import * as React from 'react'

interface MapstarWordmarkProps {
  className?: string
  /** Accessible name. Defaults to "Mapstar". */
  label?: string
  /** "light" for navy headers, "dark" for white/light surfaces, "gold" for champagne lockups. */
  tone?: 'light' | 'dark' | 'gold'
}

/* Letter slots: individual widths keep the word exact and let the gold A/R be placed precisely. */
const LETTERS = [
  { c: 'M', x: 8, w: 94, gold: false },
  { c: 'A', x: 110, w: 88, gold: false },
  { c: 'P', x: 206, w: 78, gold: false },
  { c: 'S', x: 292, w: 84, gold: false },
  { c: 'T', x: 384, w: 82, gold: false },
  { c: 'A', x: 474, w: 88, gold: true },
  { c: 'R', x: 570, w: 86, gold: true },
]

const STAR_5 =
  'M0 -1L0.2245 -0.309L0.9511 -0.309L0.3633 0.118L0.5878 0.809L0 0.382L-0.5878 0.809L-0.3633 0.118L-0.9511 -0.309L-0.2245 -0.309Z'

const SPARK_4 = 'M0 -1L0.16 -0.16L1 0L0.16 0.16L0 1L-0.16 0.16L-1 0L-0.16 -0.16Z'

/**
 * Mapstar lockup — the brand-sheet wordmark: heavy italic techno lettering,
 * silver "MAPST" with a gold "AR", gold stars set inside both A counters, a
 * gold orbit swoosh and a blazing north star over the T/A seam.
 *
 * Each glyph carries its own textLength so the fallback and webfont occupy the
 * identical footprint, and the two-tone gold accents never drift.
 */
export default function MapstarWordmark({
  className = 'h-8 w-auto',
  label = 'Mapstar',
  tone = 'light',
}: MapstarWordmarkProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '')
  const silver = `ms-silver-${uid}`
  const gold = `ms-gold-${uid}`
  const navy = `ms-navy-${uid}`
  const glow = `ms-glow-${uid}`

  const silverStops =
    tone === 'gold'
      ? ['#FFFFFF', '#FDF6DE', '#E8D9AC']
      : tone === 'dark'
      ? ['#1B3A6B', '#12305F', '#0B2146']
      : ['#FFFFFF', '#F3F8FF', '#AEBDD4']

  const goldStops =
    tone === 'gold'
      ? ['#FFEFAF', '#E7C14C', '#B78E1B']
      : ['#FFF7C9', '#FFD75A', '#E7A416', '#B57A07']

  const type = {
    fontFamily: 'var(--font-display), Orbitron, sans-serif',
    fontWeight: 900,
    fontSize: 140,
    y: 158,
  } as const

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-6 -12 702 198"
      width="690"
      height="174"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
      fill="none"
    >
      <title>{label}</title>

      <defs>
        <linearGradient id={silver} x1="0" y1="46" x2="0" y2="160" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={silverStops[0]} />
          <stop offset="0.48" stopColor={silverStops[1]} />
          <stop offset="1" stopColor={silverStops[2]} />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="40" x2="0" y2="162" gradientUnits="userSpaceOnUse">
          {goldStops.map((c, i) => (
            <stop key={c + i} offset={i / (goldStops.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={navy} x1="0" y1="52" x2="0" y2="156" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#122B52" />
          <stop offset="1" stopColor="#081326" />
        </linearGradient>
        <radialGradient id={glow} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFF8D2" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#FFD75A" stopOpacity="0.45" />
          <stop offset="1" stopColor="#FFD75A" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Orbit swoosh, tapered at both ends */}
      <path
        d="M40 60C178 12 396 2 528 36C396 24 178 34 40 60Z"
        fill={`url(#${gold})`}
        opacity="0.95"
      />

      {/* The word */}
      <g transform="translate(14 0) skewX(-8)">
        {LETTERS.map((l, i) => (
          <text
            key={i}
            {...type}
            x={l.x}
            textLength={l.w}
            lengthAdjust="spacingAndGlyphs"
            fill={l.gold || tone === 'gold' ? `url(#${gold})` : `url(#${silver})`}
          >
            {l.c}
          </text>
        ))}

        {/* Stars set in the A counters: one gold, one navy cut-out */}
        <path
          transform={`translate(${110 + 44} 134) scale(11)`}
          d={STAR_5}
          fill={tone === 'gold' ? `url(#${navy})` : `url(#${gold})`}
        />
        <path
          transform={`translate(${474 + 44} 134) scale(11)`}
          d={STAR_5}
          fill={`url(#${navy})`}
        />

        {/* Registered mark */}
        <text
          x="646"
          y="68"
          fontFamily="var(--font-geist-sans), Inter, sans-serif"
          fontWeight={600}
          fontSize={30}
          fill={tone === 'gold' ? '#B78E1B' : '#E9F1FF'}
        >
          ®
        </text>
      </g>

      {/* Blazing north star over the T/A seam */}
      <circle cx="516" cy="34" r="44" fill={`url(#${glow})`} />
      <path transform="translate(516 34) scale(27)" d={SPARK_4} fill={`url(#${gold})`} />
      <path transform="translate(516 34) scale(11.5)" d={SPARK_4} fill="#FFFFFF" opacity="0.9" />
    </svg>
  )
}


