'use client'

import * as React from 'react'

interface MapstarAppIconProps {
  className?: string
  size?: number | string
  [key: string]: unknown
}

/**
 * The Mapstar app icon (master artwork: public/logo-source.png, served as
 * /icon-512.png). Used by the rotating 3D header coin and brand lockups.
 * Regenerate with: node scripts/generate-app-icons.mjs
 */
export function MapstarAppIcon({
  className = 'h-8 w-8',
  size,
  ...props
}: MapstarAppIconProps) {
  return (
    <img
      src="/icon-512.png"
      alt=""
      draggable={false}
      width={typeof size === 'number' ? size : undefined}
      height={typeof size === 'number' ? size : undefined}
      className={`shrink-0 select-none ${className}`}
      {...props}
    />
  )
}

export default MapstarAppIcon
