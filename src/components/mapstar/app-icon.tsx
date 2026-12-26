'use client'

import * as React from 'react'

interface MapstarAppIconProps {
  className?: string
  size?: number | string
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
        className="pointer-events-none absolute left-[50.2%] top-[48.8%] h-[20.4%] w-[20.4%] -translate-x-1/2 -translate-y-1/2 rounded-full overflow-hidden flex items-center justify-center"
        style={{
          background: 'radial-gradient(circle at 35% 30%, #071b4a 0%, #020c26 70%, #010718 100%)',
          boxShadow: 'inset 0 0 3px rgba(0, 0, 0, 0.75)',
        }}
      >
        <svg
          viewBox="0 0 100 100"
          className="h-[82%] w-[82%] animate-[spin_3.6s_linear_infinite]"
        >
          <defs>
            <linearGradient id="msArrowLight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF7C2" />
              <stop offset="45%" stopColor="#FFD84D" />
              <stop offset="100%" stopColor="#E6A400" />
            </linearGradient>
            <linearGradient id="msArrowDark" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F5B81D" />
              <stop offset="100%" stopColor="#A96E00" />
            </linearGradient>
          </defs>
          {/* Faceted 3D location/navigation arrow matching the Mapstar emblem */}
          <polygon points="84,16 14,48 48,52" fill="url(#msArrowLight)" />
          <polygon points="84,16 48,52 52,86" fill="url(#msArrowDark)" />
          <polygon points="84,16 45,51 50,55" fill="#FFFBE0" opacity="0.7" />
        </svg>
      </span>
    </span>
  )
}

export default MapstarAppIcon
