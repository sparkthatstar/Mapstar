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
  const bgGradId = `mapstar-blue-bg-${id}`
  const goldChainId = `mapstar-gold-chain-${id}`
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
        {/* Soft Blue Gradient Background */}
        <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6B9BFF" />
          <stop offset="45%" stopColor="#3B6FE0" />
          <stop offset="100%" stopColor="#2A54BF" />
        </linearGradient>

        {/* Gold Gradient for Necklace Chain & Pin Trim */}
        <linearGradient id={goldChainId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5E3A8" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#B88A16" />
        </linearGradient>

        {/* Deep Navy Gradient for the Location Pendant */}
        <linearGradient id={pendantFillId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E3355" />
          <stop offset="100%" stopColor="#0F1B2D" />
        </linearGradient>

        {/* Soft Ambient Shadow for White Star */}
        <filter id={starShadowId} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#0B1220" floodOpacity="0.55" />
        </filter>

        {/* Drop Shadow for the Location Pendant */}
        <filter id={pendantShadowId} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="0.8" floodColor="#0B1220" floodOpacity="0.5" />
        </filter>
      </defs>

      {/* 1. Soft Blue Rounded Squircle Shield */}
      <rect width="64" height="64" rx="15" fill={`url(#${bgGradId})`} />
      {/* Delicate Gold Rim Accent */}
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="14.25"
        stroke="#E4C268"
        strokeOpacity="0.55"
        strokeWidth="1.5"
        fill="none"
      />

      {/* 2. Pure White Star */}
      <g filter={`url(#${starShadowId})`}>
        <path
          d="M 32 9.5
             L 38.2 25.5
             L 54.8 26.5
             L 42.0 37.0
             L 46.0 53.0
             L 32 44.0
             L 18.0 53.0
             L 22.0 37.0
             L 9.2 26.5
             L 25.8 25.5 Z"
          fill="#FFFFFF"
          stroke="#EAF2FF"
          strokeWidth="0.5"
          strokeLinejoin="round"
        />
      </g>

      {/* 3. Necklace: Draped Around the Star's Head (Neck) */}
      <path
        d="M 24.5 24.2 C 26.8 32.2, 37.2 32.2, 39.5 24.2"
        fill="none"
        stroke={`url(#${goldChainId})`}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Necklace Jewel Beads */}
      <circle cx="26.2" cy="26.8" r="1.1" fill="#F5E3A8" />
      <circle cx="37.8" cy="26.8" r="1.1" fill="#F5E3A8" />
      {/* Pendant Bail Ring */}
      <circle
        cx="32"
        cy="29.2"
        r="1.5"
        fill="none"
        stroke={`url(#${goldChainId})`}
        strokeWidth="1.3"
      />

      {/* 4. Location Sign (Map Pin) Worn as a Necklace Pendant */}
      <g filter={`url(#${pendantShadowId})`}>
        {/* Location Pin Body (Teardrop pointer resting in star center) */}
        <path
          d="M 32 44.0
             L 26.8 36.2
             A 6.0 6.0 0 1 1 37.2 36.2
             Z"
          fill={`url(#${pendantFillId})`}
          stroke={`url(#${goldChainId})`}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Location Pin Inner Circle (White Accent Hole) */}
        <circle cx="32" cy="33.8" r="2.2" fill="#FFFFFF" />
      </g>
    </svg>
  )
}

export default MapstarAppIcon
