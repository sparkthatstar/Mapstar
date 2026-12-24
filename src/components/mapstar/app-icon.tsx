'use client'

import * as React from 'react'

interface MapstarAppIconProps extends React.SVGProps<SVGSVGElement> {
  className?: string
  size?: number | string
}

export function MapstarAppIcon({
  className = 'h-8 w-8',
  size,
  ...props
}: MapstarAppIconProps) {
  const id = React.useId().replace(/:/g, '')
  const bgGradId = `mapstar-gold-bg-${id}`
  const sheenId = `mapstar-gold-sheen-${id}`
  const bronzeId = `mapstar-bronze-${id}`
  const pendantFillId = `mapstar-pendant-fill-${id}`
  const starShadowId = `star-soft-shadow-${id}`
  const pendantShadowId = `pendant-drop-shadow-${id}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`}
      {...props}
    >
      <defs>
        {/* Metallic Gold Tile */}
        <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF9E4" />
          <stop offset="30%" stopColor="#F8E49B" />
          <stop offset="62%" stopColor="#E9C55F" />
          <stop offset="100%" stopColor="#C9A227" />
        </linearGradient>

        {/* Diagonal light sweep for a polished metal look */}
        <radialGradient id={sheenId} cx="28%" cy="16%" r="82%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Deep Bronze for Rim & Pin Outline */}
        <linearGradient id={bronzeId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#C9A227" />
          <stop offset="50%" stopColor="#A9821A" />
          <stop offset="100%" stopColor="#A9821A" />
        </linearGradient>

        {/* Deep Navy Pendant (quiet blue accent only) */}
        <linearGradient id={pendantFillId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E3355" />
          <stop offset="100%" stopColor="#0F1B2D" />
        </linearGradient>

        {/* Warm shadow under the white star */}
        <filter id={starShadowId} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#A9821A" floodOpacity="0.45" />
        </filter>

        {/* Drop Shadow for the Location Pendant */}
        <filter id={pendantShadowId} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="0.8" floodColor="#A9821A" floodOpacity="0.45" />
        </filter>
      </defs>

      {/* 1. Metallic Gold Squircle */}
      <rect width="64" height="64" rx="15" fill={`url(#${bgGradId})`} />
      <rect width="64" height="64" rx="15" fill={`url(#${sheenId})`} />
      {/* Engraved bronze rim + inner light catch */}
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="14.25"
        stroke="#A9821A"
        strokeOpacity="0.45"
        strokeWidth="1.25"
        fill="none"
      />
      <rect
        x="2.6"
        y="2.6"
        width="58.8"
        height="58.8"
        rx="12.4"
        stroke="#FFFFFF"
        strokeOpacity="0.35"
        strokeWidth="0.75"
        fill="none"
      />

      {/* 2. Mapstar Blue Star */}
      <g filter={`url(#${starShadowId})`}>
        <path
          d="M 32 11.75
             L 37.58 26.15
             L 52.52 27.05
             L 41.0 36.5
             L 44.6 50.9
             L 32 42.8
             L 19.4 50.9
             L 23.0 36.5
             L 11.48 27.05
             L 26.42 26.15 Z"
          fill="#2563EB"
          stroke="#DBEAFE"
          strokeWidth="0.5"
          strokeLinejoin="round"
        />
      </g>

      {/* 3. Location Pin Pendant (navy = the only blue touch) */}
      <g filter={`url(#${pendantShadowId})`}>
        <path
          d="M 32 44.0
             L 26.8 36.2
             A 6.0 6.0 0 1 1 37.2 36.2
             Z"
          fill={`url(#${pendantFillId})`}
          stroke={`url(#${bronzeId})`}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="33.8" r="2.2" fill="#FFFFFF" />
      </g>
    </svg>
  )
}

export default MapstarAppIcon
