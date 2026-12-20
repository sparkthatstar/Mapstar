'use client'

import * as React from 'react'

interface MapstarWordmarkProps {
  className?: string
  /** Accessible name. Defaults to "Mapstar". */
  label?: string
  /** "light" for navy headers, "dark" for white/light surfaces, "gold" for champagne lockups. */
  tone?: 'light' | 'dark' | 'gold'
  /** Pixel font size of the wordmark text. The lockup height follows it. */
  fontSize?: number
}

const STAR_5 =
  'M0 -1L0.2245 -0.309L0.9511 -0.309L0.3633 0.118L0.5878 0.809L0 0.382L-0.5878 0.809L-0.3633 0.118L-0.9511 -0.309L-0.2245 -0.309Z'

const SPARK_4 = 'M0 -1L0.16 -0.16L1 0L0.16 0.16L0 1L-0.16 -0.16L-1 0L-0.16 -0.16Z'

function gradientText(stops: string[]): React.CSSProperties {
  return {
    backgroundImage: `linear-gradient(180deg, ${stops.join(', ')})`,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  }
}

/**
 * Mapstar lockup — brand-sheet wordmark: heavy italic Orbitron lettering,
 * silver "MAPST" with a gold "AR", stars set inside both A counters, a gold
 * orbit swoosh and a blazing north star over the T/A seam.
 *
 * Rendered as HTML text (not SVG <text>): iOS Safari/WebKit distorts SVG
 * text forced into fixed slots via textLength/lengthAdjust (glyphs overlap
 * into shapes like "MFFETFF"), and skew transforms on SVG text rasterize
 * poorly there. HTML text with the same webfont (and a clean sans fallback
 * if it fails) renders the identical lockup correctly on every browser.
 */
export default function MapstarWordmark({
  className = 'h-8 w-auto',
  label = 'Mapstar',
  tone = 'light',
  fontSize = 26,
}: MapstarWordmarkProps) {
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

  const letters: Array<{ c: string; gold: boolean; star?: 'gold' | 'navy' }> = [
    { c: 'M', gold: false },
    { c: 'A', gold: false, star: tone === 'gold' ? 'navy' : 'gold' },
    { c: 'P', gold: false },
    { c: 'S', gold: false },
    { c: 'T', gold: false },
    { c: 'A', gold: true, star: 'navy' },
    { c: 'R', gold: true },
  ]

  return (
    <span
      role="img"
      aria-label={label}
      className={`relative inline-flex shrink-0 items-center ${className}`}
      style={{
        fontFamily: 'var(--font-display), Orbitron, sans-serif',
        fontWeight: 900,
        fontSize: `${fontSize}px`,
        lineHeight: 1,
        letterSpacing: '0.01em',
      }}
    >
      <title>{label}</title>

      {/* Orbit swoosh behind the word */}
      <svg
        aria-hidden="true"
        viewBox="0 0 690 174"
        preserveAspectRatio="none"
        className="pointer-events-none absolute left-0 top-[0.08em] h-[0.62em] w-full"
      >
        <defs>
          <linearGradient id="ms-wordmark-swoosh" x1="0" y1="0" x2="1" y2="0">
            {goldStops.map((c, i) => (
              <stop key={c + i} offset={i / (goldStops.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        <path
          d="M40 60C178 12 396 2 528 36C396 24 178 34 40 60Z"
          fill="url(#ms-wordmark-swoosh)"
          opacity="0.95"
        />
      </svg>

      {/* The word (skewed italic techno lean, like the brand sheet) */}
      <span
        className="relative inline-flex"
        style={{ transform: 'skewX(-8deg)' }}
      >
        {letters.map((l, i) => (
          <span key={i} className="relative inline-block" style={gradientText(l.gold ? goldStops : silverStops)}>
            {l.c}
            {l.star && (
              <svg
                aria-hidden="true"
                viewBox="-1 -1 2 2"
                className="pointer-events-none absolute left-1/2 top-[62%] h-[0.34em] w-[0.34em] -translate-x-1/2 -translate-y-1/2"
              >
                <path d={STAR_5} fill={l.star === 'gold' ? '#E7C14C' : '#0E2244'} />
              </svg>
            )}
          </span>
        ))}
        <span
          aria-hidden="true"
          className="relative -ml-[0.05em] -mr-[0.1em] inline-block align-top"
          style={{
            fontFamily: 'var(--font-geist-sans), Inter, sans-serif',
            fontWeight: 600,
            fontSize: '0.32em',
            lineHeight: 1,
            color: tone === 'gold' ? '#B78E1B' : tone === 'dark' ? '#12305F' : '#E9F1FF',
            transform: 'translateY(0.18em)',
          }}
        >
          ®
        </span>
      </span>

      {/* Blazing north star over the T/A seam */}
      <span aria-hidden="true" className="pointer-events-none absolute right-[13%] top-[-0.72em] h-[1.15em] w-[1.15em]">
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(255,248,210,0.95) 0%, rgba(255,215,90,0.45) 45%, rgba(255,215,90,0) 70%)',
          }}
        />
        <svg viewBox="-1 -1 2 2" className="relative h-full w-full">
          <path d={SPARK_4} fill="#E7C14C" />
          <path d={SPARK_4} fill="#FFFFFF" opacity="0.9" transform="scale(0.42)" />
        </svg>
      </span>
    </span>
  )
}
