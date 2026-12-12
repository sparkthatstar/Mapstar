'use client'

import * as React from 'react'
import MapstarAppIcon from '@/components/mapstar/app-icon'

interface Mapstar3DIconProps {
  /** Size classes for the lockup, e.g. `h-12 w-12`. */
  className?: string
  /** Visual thickness of the coin, in px. */
  depth?: number
  /** Seconds for one full revolution. */
  duration?: number
}

/**
 * The Mapstar app icon as a slowly turning, solid gold coin.
 *
 * The mark is built as a real 3D object: a front and back face with the app
 * icon, a stack of gold edge slices for the extruded body and two side rims so
 * the coin stays solid when it passes edge-on. A movable specular streak and a
 * warm halo supply the polish.
 */
export default function Mapstar3DIcon({
  className = 'h-12 w-12',
  depth = 6,
  duration = 18,
}: Mapstar3DIconProps) {
  const slices = Math.max(8, Math.round(depth * 2))

  const style = {
    '--ms3d-depth': `${depth}px`,
    '--ms3d-duration': `${duration}s`,
  } as React.CSSProperties

  return (
    <span className={`ms3d ${className}`} style={style} aria-hidden="true">
      <span className="ms3d__glow" />

      <span className="ms3d__stage">
        <span className="ms3d__coin">
          {/* Extruded body: thin gold slices filling the thickness */}
          {Array.from({ length: slices }, (_, i) => {
            const z = -depth / 2 + ((i + 0.5) * depth) / slices
            return (
              <span
                key={i}
                className="ms3d__edge"
                style={{ transform: `translateZ(${z.toFixed(2)}px)` }}
              />
            )
          })}

          {/* Side walls so the coin never turns into a paper-thin line */}
          <span className="ms3d__rim ms3d__rim--right" />
          <span className="ms3d__rim ms3d__rim--left" />

          {/* Faces */}
          <span className="ms3d__face ms3d__face--back">
            <MapstarAppIcon className="h-full w-full" />
          </span>
          <span className="ms3d__face ms3d__face--front">
            <MapstarAppIcon className="h-full w-full" />
            <span className="ms3d__sheen" />
          </span>
        </span>
      </span>
    </span>
  )
}
