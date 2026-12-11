'use client'

import MapstarAppIcon from '@/components/mapstar/app-icon'

interface FestiveMapstarBrandProps {
  onClick?: () => void
}

export default function FestiveMapstarBrand({ onClick }: FestiveMapstarBrandProps) {
  return (
    <div
      onClick={onClick}
      className="flex items-center gap-2.5 cursor-pointer group select-none"
    >
      <div className="relative">
        <MapstarAppIcon className="h-8 w-8 sm:h-9 sm:w-9 shadow-md shadow-[#2A54BF]/20 group-hover:scale-105 transition-transform" />
        {/* Subtle festive holly accent on icon corner */}
        <svg
          viewBox="0 0 24 24"
          className="absolute -top-1.5 -right-1.5 h-4 w-4 drop-shadow-xs pointer-events-none"
          aria-hidden="true"
        >
          <path d="M12 10 C8 6, 4 8, 5 12 C9 12, 11 11, 12 10 Z" fill="#15803D" />
          <path d="M12 10 C16 6, 20 8, 19 12 C15 12, 13 11, 12 10 Z" fill="#16A34A" />
          <circle cx="11" cy="11.5" r="2" fill="#DC2626" />
          <circle cx="13.5" cy="11.5" r="1.8" fill="#EF4444" />
        </svg>
      </div>

      <div className="flex flex-col text-left">
        <div className="flex items-center gap-1.5">
          {/* Brand Name with Santa Hat perched on the M */}
          <span className="relative inline-flex items-baseline text-xl sm:text-2xl font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] tracking-tight">
            {/* Crisp SVG Santa Hat */}
            <svg
              viewBox="0 0 36 28"
              className="absolute -top-3 -left-2 h-5 w-6 -rotate-12 drop-shadow-xs pointer-events-none"
              aria-hidden="true"
            >
              <path
                d="M6 20 C8 8, 20 3, 30 9 C26 12, 23 16, 23 20 Z"
                fill="#DC2626"
              />
              <rect x="4" y="18" width="21" height="5.5" rx="2.75" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.8" />
              <circle cx="31" cy="10" r="3.2" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.8" />
            </svg>
            <span>Mapstar</span>
          </span>

          {/* Classy Holiday Sparkle + PRO badge */}
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#991B1B] dark:text-[#FCA5A5] bg-gradient-to-r from-[#FEF2F2] via-[#FFFBEB] to-[#F0FDF4] dark:from-[#2B1215] dark:via-[#261F10] dark:to-[#0F2417] px-1.5 py-0.5 rounded-md border border-[#FECACA]/80 dark:border-[#7F1D1D]/60 shadow-2xs">
            <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 text-[#D97706] dark:text-[#FBBF24]" fill="currentColor" aria-hidden="true">
              <path d="M8 0l1.9 5.3L15.5 6l-4.2 3.6L12.6 15 8 11.9 3.4 15l1.3-5.4L.5 6l5.6-.7z" />
            </svg>
            <span>PRO</span>
          </span>
        </div>

        <p className="text-[11px] text-[#2E4A68] dark:text-[#7F9CC4] font-medium tracking-tight leading-tight">
          Properties, Vehicles, Auctions &amp; Marketplace
        </p>
      </div>
    </div>
  )
}
