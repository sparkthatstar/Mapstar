'use client'

import { useState, useEffect, useMemo } from 'react'
import { Badge } from '@/components/ui/badge'
import { Camera, Droplet, Zap, Toilet, Car, Sparkles, Building2, ChevronRight, Bookmark, Tag, Truck, Gavel, BedDouble, Video } from 'lucide-react'
import { MockListing, formatNaira, PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import { getCategoryMeta, normalizeCategory } from '@/lib/categories'
import { formatAuctionTimeLeft, isVehicleAuction } from '@/lib/auction'

interface ListingCardProps {
  listing: MockListing
  selected: boolean
  onSelect: (id: string) => void
  isSaved?: boolean
  onToggleSave?: (id: string) => void
}

const STATUS_AVAILABLE_COLOR =
  'bg-[#E6F7ED] text-[#15803D] border-[#C6F0D4] dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
const STATUS_NEUTRAL_COLOR =
  'bg-[#EAF0FE] text-[#1E3A8A] border-[#DCE7F7] dark:bg-[#16233A] dark:text-[#6E9BF8] dark:border-[#223250]'
const STATUS_NEUTRAL_DOT = 'bg-[#3B6FE0] dark:bg-[#6E9BF8]'

const STATUS_LABEL: Record<string, { label: string; color: string; dot: string }> = {
  AVAILABLE: { label: 'Available Now', color: STATUS_AVAILABLE_COLOR, dot: 'bg-[#16A34A] dark:bg-emerald-400' },
  COMING_SOON: { label: 'Coming Soon', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
  UNDER_INSPECTION: { label: 'In Inspection', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
  RECENTLY_LET: { label: 'Recently Let', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
}

export default function ListingCard({ listing, selected, onSelect, isSaved = false, onToggleSave }: ListingCardProps) {
  const status = STATUS_LABEL[listing.status] ?? STATUS_LABEL.AVAILABLE
  const category = normalizeCategory(listing.category)
  const categoryMeta = getCategoryMeta(category)
  const isAuction = category === 'CARS' && isVehicleAuction(listing.details)
  const photoCount = listing.photoUrls && listing.photoUrls.length > 0 ? listing.photoUrls.length : listing.photoCount || 0

  const mediaSlides = useMemo(() => {
    const items: Array<{ type: 'image' | 'video'; url: string }> = []
    if (Array.isArray(listing.photoUrls)) {
      for (const u of listing.photoUrls) {
        if (u) items.push({ type: 'image', url: u })
      }
    }
    if (listing.videoUrl) {
      items.push({ type: 'video', url: listing.videoUrl })
    }
    return items
  }, [listing.photoUrls, listing.videoUrl])

  const [slideIdx, setSlideIdx] = useState(0)

  useEffect(() => {
    if (mediaSlides.length <= 1) return
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % mediaSlides.length)
    }, 3500)
    return () => clearInterval(timer)
  }, [mediaSlides.length])

  const activeSlide = mediaSlides[slideIdx % Math.max(1, mediaSlides.length)]

  return (
    <div
      onClick={() => onSelect(listing.id)}
      className={`group relative w-full text-left rounded-[22px] p-3.5 transition-all duration-200 cursor-pointer overflow-hidden border border-l-[3.5px] ${
        selected
          ? 'bg-[#F0F5FF] border-[#3B6FE0] border-l-[#D4AF37] ring-1 ring-[#3B6FE0]/40 shadow-[0_10px_28px_-10px_rgba(15,27,45,0.22)] dark:bg-[#101A2B] dark:border-[#2A54BF] dark:border-l-[#D4AF37] -translate-y-0.5'
          : 'bg-white border-white/90 border-l-[#D4AF37] shadow-[0_6px_22px_-8px_rgba(15,27,45,0.12)] hover:shadow-[0_10px_28px_-8px_rgba(15,27,45,0.18)] hover:-translate-y-0.5 dark:bg-[#0D1626] dark:border-[#223250] dark:border-l-[#D4AF37] dark:hover:bg-[#132036]'
      }`}
    >
      <div className="flex gap-3.5 items-stretch">
        {/* Uniform Rounded Thumbnail (auto-cycling photos & video) */}
        <div className="relative h-[132px] w-[124px] sm:h-[136px] sm:w-[136px] shrink-0 overflow-hidden rounded-[16px] bg-gradient-to-br from-[#F4F7FC] via-[#EAF0FE] to-[#F4F7FC] dark:from-[#0B1220] dark:via-[#14223B] dark:to-[#0B1220] border border-[#DCE7F7]/80 dark:border-[#223250] flex items-center justify-center">
          {activeSlide ? (
            activeSlide.type === 'video' ? (
              <video
                key={activeSlide.url}
                src={activeSlide.url}
                muted
                autoPlay
                loop
                playsInline
                preload="metadata"
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={activeSlide.url}
                src={activeSlide.url}
                alt={listing.title}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover object-center transition-all duration-500 group-hover:scale-105"
              />
            )
          ) : (
            <Building2 className="h-9 w-9 text-[#1D3E8A]/30 dark:text-[#6E9BF8]/30 group-hover:text-[#1D3E8A] dark:group-hover:text-[#6E9BF8] transition duration-300" />
          )}

          {listing.featured && (
            <div className="absolute top-2 left-2 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#B08A1E] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow-sm z-10">
              FEATURED
            </div>
          )}

          {/* Circular White Bookmark Button */}
          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleSave(listing.id)
              }}
              className={`absolute top-2 right-2 h-8 w-8 rounded-full flex items-center justify-center shadow-md transition-all duration-150 z-10 cursor-pointer ${
                isSaved
                  ? 'bg-[#0F1E3D] text-[#E4C35A] ring-1 ring-[#D4AF37] scale-105'
                  : 'bg-white text-[#0F1E3D] hover:text-[#1D5BFF] hover:scale-105'
              }`}
              title={isSaved ? 'Remove from saved listings' : 'Save listing'}
              aria-label={isSaved ? 'Remove from saved listings' : 'Save listing'}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-[#E4C35A]' : ''}`} />
            </button>
          )}

          {/* Bottom-left Photo Count Pill */}
          {photoCount > 0 && (
            <div className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 text-white px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-xs z-10">
              <Camera className="h-3 w-3 shrink-0" />
              <span>
                {photoCount} {photoCount === 1 ? 'photo' : 'photos'}
              </span>
            </div>
          )}
        </div>

        {/* Card Body */}
        <div className="flex-1 min-w-0 h-[132px] sm:h-[136px] flex flex-col justify-between py-0.5 overflow-hidden">
          <div className="space-y-1.5">
            {/* Title + Price Row */}
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[15px] font-extrabold text-[#0F1E3D] group-hover:text-[#1D5BFF] dark:text-[#EAF2FF] dark:group-hover:text-[#7FA8FF] line-clamp-1 leading-snug transition">
                {listing.title}
              </h3>
              <div className="text-right shrink-0">
                <div className="text-[16px] font-extrabold text-[#0F1E3D] dark:text-[#EAF2FF] leading-none tracking-tight">
                  {formatNaira(listing.annualRent)}
                </div>
                {category === 'REAL_ESTATE' && (
                  <div className="text-[11px] text-[#475569] dark:text-[#93A7C4] font-medium mt-0.5">/year</div>
                )}
                {isAuction && (
                  <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold mt-0.5">
                    {Number(listing.details?.bidCount) > 0
                      ? `${listing.details?.bidCount} bid${Number(listing.details?.bidCount) === 1 ? '' : 's'}`
                      : 'Starting bid'}
                  </div>
                )}
              </div>
            </div>

            {/* Category | Location */}
            <div className="text-[13px] text-[#334155] dark:text-[#93A7C4] leading-snug line-clamp-2">
              <span className={category === 'REAL_ESTATE' ? 'text-[#0F1E3D] dark:text-[#EAF2FF] font-medium' : 'text-[#1D5BFF] dark:text-[#7FA8FF] font-medium'}>
                {category === 'CARS'
                  ? `${listing.details?.year || ''} ${listing.details?.make || ''} ${listing.details?.model || ''}`.trim() || 'Vehicle'
                  : category === 'REAL_ESTATE'
                    ? (PROPERTY_TYPE_LABELS[listing.propertyType] || listing.propertyType)
                    : (listing.details?.subcategory || categoryMeta.shortLabel)}
              </span>
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">|</span>
              <span>{listing.area}, {listing.city}</span>
            </div>

            {/* Status Pill Row */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${status.color}`}>
                <span className={`w-2 h-2 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              {isAuction && (
                <Badge variant="outline" className="h-5 rounded-full text-[10px] gap-1 px-2 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300">
                  <Gavel className="h-2.5 w-2.5" /> {formatAuctionTimeLeft(listing.details?.auctionEndsAt)}
                </Badge>
              )}
              {listing.fairPriceBadge && (
                <Badge variant="outline" className="h-5 rounded-full text-[10px] gap-1 px-2 border-[#DCE7F7] bg-[#EAF0FE] text-[#1D3E8A] dark:border-[#223250] dark:text-[#7FA8FF] dark:bg-[#16233A]">
                  <Sparkles className="h-2.5 w-2.5" /> Fair Price
                </Badge>
              )}
              {listing.has360Tour && (
                <Badge variant="outline" className="h-5 rounded-full text-[10px] gap-1 px-2 border-[#DCE7F7] bg-[#F6F9FF] text-[#0F1B2D] dark:border-[#223250] dark:text-stone-300 dark:bg-[#0B1220]">
                  <Camera className="h-2.5 w-2.5 text-[#1D5BFF]" /> 360°
                </Badge>
              )}
            </div>
          </div>

          {/* Bottom Metadata + Outlined Pill CTA */}
          <div className="mt-2.5 pt-2 flex items-center justify-between gap-2 text-[12px] text-[#334155] dark:text-[#93A7C4]">
            {category === 'CARS' ? (
              <div className="flex items-center gap-2 min-w-0 truncate">
                <span className="inline-flex items-center gap-1 font-medium text-[#0F1E3D] dark:text-[#EAF2FF] truncate">
                  <Car className="h-3.5 w-3.5 text-[#475569] dark:text-[#93A7C4] shrink-0" />
                  <span className="truncate">
                    {listing.details?.transmission || listing.details?.condition || 'Vehicle'}
                  </span>
                </span>
              </div>
            ) : category === 'REAL_ESTATE' ? (
              <div className="flex items-center gap-2 min-w-0 truncate">
                {listing.bedrooms > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F1E3D] dark:text-[#EAF2FF] shrink-0">
                    <BedDouble className="h-3.5 w-3.5 text-[#475569] dark:text-[#93A7C4]" /> {listing.bedrooms} bed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F1E3D] dark:text-[#EAF2FF] shrink-0">
                    <Toilet className="h-3.5 w-3.5 text-[#475569] dark:text-[#93A7C4]" /> {listing.bathrooms} bath
                  </span>
                )}
                {listing.hasBorehole && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[#1D5BFF] dark:text-[#7FA8FF] font-medium shrink-0">
                    <Droplet className="h-3 w-3" /> Water
                  </span>
                )}
                {listing.hasPrepaidMeter && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[#1D5BFF] dark:text-[#7FA8FF] font-medium shrink-0">
                    <Zap className="h-3 w-3" /> Prepaid
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                {listing.details?.condition ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F1E3D] dark:text-[#EAF2FF] leading-tight">
                    <Tag className="h-3.5 w-3.5 text-[#475569] dark:text-[#93A7C4] shrink-0" />
                    <span className="truncate">{listing.details.condition}</span>
                  </span>
                ) : listing.details?.brand ? (
                  <span className="font-medium text-[#0F1E3D] dark:text-[#EAF2FF] truncate">
                    {listing.details.brand}
                  </span>
                ) : listing.details?.deliveryOption ? (
                  <span className="inline-flex items-center gap-1 text-[#475569] dark:text-[#93A7C4] truncate">
                    <Truck className="h-3.5 w-3.5 shrink-0" /> {listing.details.deliveryOption}
                  </span>
                ) : null}
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelect(listing.id)
              }}
              className="inline-flex items-center gap-0.5 rounded-full border border-[#DCE7F7] dark:border-[#2B3E5E] bg-white dark:bg-[#101A2B] px-3.5 py-1.5 text-[12px] font-bold text-[#1D3E8A] dark:text-[#7FA8FF] shadow-[0_2px_8px_-4px_rgba(15,27,45,0.2)] group-hover:bg-[#EAF0FE] group-hover:border-[#93B4F5] dark:group-hover:bg-[#182742] transition shrink-0 cursor-pointer"
            >
              <span>{category === 'REAL_ESTATE' ? 'Inspect' : 'View'}</span>
              <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
