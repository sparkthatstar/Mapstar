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
      {/* Center dark medallion covering the static arrow + faceted 3D gold compass */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[50.2%] top-[48.8%] h-[22.5%] w-[22.5%] rounded-full overflow-hidden flex items-center justify-center border border-[#F5D76E]/70"
        style={{
          transform: 'translate3d(-50%, -50%, 0.4px)',
          transformStyle: 'preserve-3d',
          background: 'radial-gradient(circle at 35% 28%, #0C2A6B 0%, #041235 65%, #01081A 100%)',
          boxShadow: 'inset 0 0 4px rgba(0, 0, 0, 0.85), 0 0 3px rgba(245, 215, 110, 0.35)',
        }}
      >
        {/* Subtle static compass bezel & cardinal ticks */}
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full pointer-events-none">
          <circle cx="50" cy="50" r="46" fill="none" stroke="#E4C35A" strokeOpacity="0.4" strokeWidth="1.5" />
          <line x1="50" y1="5" x2="50" y2="13" stroke="#FFF4C2" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="50" y1="87" x2="50" y2="95" stroke="#E4C35A" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="5" y1="50" x2="13" y2="50" stroke="#E4C35A" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="87" y1="50" x2="95" y2="50" stroke="#E4C35A" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
        </svg>

        {/* Rotating faceted 3D compass needle (paused while 3D coin turns) */}
        <svg
          viewBox="0 0 100 100"
          className="ms3d__compass h-[88%] w-[88%] relative"
          style={{
            ...(compassDuration !== 12
              ? { animation: `spin ${compassDuration}s linear infinite` }
              : {}),
            filter: 'drop-shadow(0 0 2.5px rgba(255, 225, 110, 0.8))',
          }}
        >
          <defs>
            <linearGradient id="msArrowLight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="40%" stopColor="#FFE97D" />
              <stop offset="100%" stopColor="#F5B000" />
            </linearGradient>
            <linearGradient id="msArrowDark" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFC72C" />
              <stop offset="100%" stopColor="#9E6300" />
            </linearGradient>
            <linearGradient id="msArrowTail" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7FA8FF" />
              <stop offset="100%" stopColor="#2A54BF" />
            </linearGradient>
          </defs>
          {/* North-East faceted gold pointer + crisp counter-balance tail */}
          <polygon points="88,12 46,44 50,50" fill="url(#msArrowLight)" stroke="#FFF9D6" strokeWidth="1.6" strokeLinejoin="round" />
          <polygon points="88,12 50,50 56,54" fill="url(#msArrowDark)" stroke="#D98F00" strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="16,84 46,44 50,50" fill="url(#msArrowTail)" opacity="0.92" />
          <polygon points="16,84 50,50 56,54" fill="#163063" opacity="0.95" />
          <circle cx="50" cy="50" r="6" fill="#FFF7CC" stroke="#B87700" strokeWidth="2" />
        </svg>
      </span>
    </span>
  )
}

export default MapstarAppIcon
