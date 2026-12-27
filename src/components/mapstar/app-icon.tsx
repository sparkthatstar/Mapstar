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
      {/* Center dark medallion covering the static arrow + continuously rotating 3D gold arrow */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[50.2%] top-[48.8%] h-[21.5%] w-[21.5%] rounded-full overflow-hidden flex items-center justify-center"
        style={{
          transform: 'translate3d(-50%, -50%, 0.4px)',
          transformStyle: 'preserve-3d',
          background: 'radial-gradient(circle at 35% 30%, #071b4a 0%, #020c26 70%, #010718 100%)',
          boxShadow: 'inset 0 0 3px rgba(0, 0, 0, 0.75)',
        }}
      >
        <svg
          viewBox="0 0 100 100"
          className="h-[94%] w-[94%]"
          style={{
            animation: `spin ${compassDuration}s linear infinite`,
            filter: 'drop-shadow(0 0 2px rgba(255, 225, 110, 0.75))',
          }}
        >
          <defs>
            <linearGradient id="msArrowLight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="35%" stopColor="#FFE566" />
              <stop offset="100%" stopColor="#F5B000" />
            </linearGradient>
            <linearGradient id="msArrowDark" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFC72C" />
              <stop offset="100%" stopColor="#B87700" />
            </linearGradient>
          </defs>
          {/* Bold faceted 3D location/navigation arrow matching the Mapstar emblem */}
          <polygon points="92,8 6,42 44,56" fill="url(#msArrowLight)" stroke="#FFF7C2" strokeWidth="2.5" strokeLinejoin="round" />
          <polygon points="92,8 44,56 58,94" fill="url(#msArrowDark)" stroke="#E59E00" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="92,8 41,54 47,60" fill="#FFFFFF" opacity="0.85" />
        </svg>
      </span>
    </span>
  )
}

export default MapstarAppIcon
