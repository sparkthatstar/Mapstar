'use client'

import MapstarAppIcon from '@/components/mapstar/app-icon'

interface MapstarLoaderProps {
  label?: string
  fullScreen?: boolean
  sizeClass?: string
}

export default function MapstarLoader({
  label = 'Loading Mapstar…',
  fullScreen = false,
  sizeClass = 'h-16 w-16',
}: MapstarLoaderProps) {
  return (
    <div
      className={
        fullScreen
          ? 'fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#EEF3FB] dark:bg-[#070B14] text-[#0F1B2D] dark:text-[#EAF2FF] gap-3'
          : 'h-full w-full min-h-[180px] flex flex-col items-center justify-center bg-[#F6F9FF] dark:bg-[#0B1220] text-[#2E4A68] dark:text-[#7F9CC4] gap-3 p-6'
      }
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-3 rounded-full bg-amber-400/25 blur-lg animate-pulse"
        />
        <MapstarAppIcon className={`${sizeClass} relative drop-shadow-md`} compassDuration={3.2} />
      </div>
      {label && (
        <span className="text-xs font-semibold tracking-wide text-[#2E4A68] dark:text-[#93A7C4] animate-pulse">
          {label}
        </span>
      )}
    </div>
  )
}
