'use client'

import * as React from 'react'

interface MapstarAppIconProps {
  className?: string
  size?: number | string
  compassDuration?: number
  [key: string]: unknown
}

/**
 * The Mapstar app icon (master artwork: public/logo-source.png, served as
 * /icon-512.png) with a continuously rotating clockwise location arrow at the
 * center of the star. Used by the rotating 3D header coin and brand lockups.
 */
export function MapstarAppIcon({
  className = 'h-8 w-8',
  size,
  compassDuration = 12,
  ...props
}: MapstarAppIconProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 select-none items-center justify-center ${className}`}
      style={
        typeof size === 'number'
          ? { width: size, height: size }
          : typeof size === 'string'
          ? { width: size, height: size }
          : undefined
      }
      {...props}
    >
      <img
        src="/icon-512.png"
        alt=""
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
      {/* Center dark medallion covering the static arrow + crisp faceted 3D gold arrow (pauses during 3D turn) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[50.2%] top-[48.8%] h-[22%] w-[22%] rounded-full overflow-hidden flex items-center justify-center ring-1 ring-[#F5D76E]/55"
        style={{
          transform: 'translate3d(-50%, -50%, 0.4px)',
          transformStyle: 'preserve-3d',
          background: 'radial-gradient(circle at 35% 30%, #0A2563 0%, #031030 70%, #010718 100%)',
          boxShadow: 'inset 0 0 3.5px rgba(0, 0, 0, 0.85)',
        }}
      >
        <svg
          viewBox="0 0 100 100"
          className="ms3d__compass h-[92%] w-[92%]"
          style={{
            ...(compassDuration !== 12
              ? { animation: `spin ${compassDuration}s linear infinite` }
              : {}),
            filter: 'drop-shadow(0 0 2.5px rgba(255, 228, 120, 0.85))',
          }}
        >
          <defs>
            <linearGradient id="msArrowLight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="32%" stopColor="#FFEC85" />
              <stop offset="100%" stopColor="#F5B000" />
            </linearGradient>
            <linearGradient id="msArrowDark" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFC72C" />
              <stop offset="100%" stopColor="#A66800" />
            </linearGradient>
          </defs>
          {/* Former faceted 3D location/navigation arrow rendered crisp & high-contrast */}
          <polygon points="92,8 6,42 44,56" fill="url(#msArrowLight)" stroke="#FFFFFF" strokeWidth="3.2" strokeLinejoin="round" />
          <polygon points="92,8 44,56 58,94" fill="url(#msArrowDark)" stroke="#F5B000" strokeWidth="2.6" strokeLinejoin="round" />
          <polygon points="92,8 41,54 47,60" fill="#FFFFFF" opacity="0.95" />
        </svg>
      </span>
    </span>
  )
}

export default MapstarAppIcon
