'use client'

import { Badge } from '@/components/ui/badge'
import { Star, Shield, ShieldCheck, Video, Camera, Droplet, Zap, Toilet, Wifi, Car, Sparkles, Building2, ChevronRight, Bookmark, Tag, Truck, Gavel, Clock } from 'lucide-react'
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

// Status text only — houses are not color-coded by status.
const STATUS_NEUTRAL_COLOR =
  'bg-[#EAF0FE] text-[#2A54BF] border-[#DCE7F7] dark:bg-[#16233A] dark:text-[#6E9BF8] dark:border-[#223250]'
const STATUS_NEUTRAL_DOT = 'bg-[#3B6FE0] dark:bg-[#6E9BF8]'

const STATUS_LABEL: Record<string, { label: string; color: string; dot: string }> = {
  AVAILABLE: { label: 'Available Now', color: STATUS_NEUTRAL_COLOR, dot: 'bg-emerald-500 dark:bg-emerald-400' },
  COMING_SOON: { label: 'Coming Soon', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
  UNDER_INSPECTION: { label: 'In Inspection', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
  RECENTLY_LET: { label: 'Recently Let', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
  VERIFIED: { label: 'Verified Lodge', color: STATUS_NEUTRAL_COLOR, dot: STATUS_NEUTRAL_DOT },
}

export default function ListingCard({ listing, selected, onSelect, isSaved = false, onToggleSave }: ListingCardProps) {
  const status = STATUS_LABEL[listing.status] ?? STATUS_LABEL.AVAILABLE
  const category = normalizeCategory(listing.category)
  const categoryMeta = getCategoryMeta(category)
  const isAuction = category === 'CARS' && isVehicleAuction(listing.details)

  return (
    <div
      onClick={() => onSelect(listing.id)}
      className={`group w-full text-left rounded-2xl border p-4 transition-all duration-200 cursor-pointer ${
        selected
          ? 'bg-[#EAF0FE]/80 border-[#3B6FE0] ring-1 ring-[#3B6FE0] shadow-md dark:bg-[#101A2B] dark:border-[#2A54BF] dark:ring-[#2A54BF] dark:shadow-xl dark:shadow-[#101A2B]/50 -translate-y-0.5'
          : 'bg-white border-[#DCE7F7] shadow-xs hover:bg-[#F6F9FF] hover:border-[#2A54BF]/60 hover:shadow-md hover:-translate-y-0.5 dark:bg-[#0B1220] dark:border-[#223250] dark:hover:bg-[#16233A] dark:hover:border-[#2A54BF]/70 dark:hover:shadow-lg dark:hover:shadow-black/60'
      }`}
    >
      <div className="flex gap-3.5">
        {/* Modern Responsive Thumbnail */}
        <div className="relative h-26 w-26 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#F6F9FF] via-[#EAF0FE] to-[#F6F9FF] dark:from-[#0B1220] dark:via-[#101A2B] dark:to-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center">
          {listing.photoUrls && listing.photoUrls[0] ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={listing.photoUrls[0]}
              alt={listing.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <Building2 className="h-9 w-9 text-[#2A54BF]/30 dark:text-[#6E9BF8]/30 group-hover:text-[#2A54BF] dark:group-hover:text-[#6E9BF8] group-hover:scale-105 transition duration-300" />
          )}

          {listing.featured && (
            <div className="absolute top-1.5 left-1.5 rounded bg-gradient-to-r from-[#3B6FE0] to-[#2A54BF] px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider text-white shadow-md shadow-[#3B6FE0]/40 z-10">
              FEATURED
            </div>
          )}

          {/* Save / Bookmark Button directly on Thumbnail */}
          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleSave(listing.id)
              }}
              className={`absolute top-1.5 right-1.5 p-1 rounded-md transition-all duration-150 backdrop-blur-xs z-10 cursor-pointer ${
                isSaved
                  ? 'bg-[#EAF0FE] text-[#2A54BF] dark:bg-[#16233A] dark:text-[#6E9BF8] shadow-sm opacity-100 scale-105'
                  : 'bg-white/80 dark:bg-black/60 text-slate-500 hover:text-[#2A54BF] dark:hover:text-[#6E9BF8] opacity-75 hover:opacity-100'
              }`}
              title={isSaved ? 'Remove from saved listings' : 'Save listing'}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#3B6FE0] dark:fill-[#7FA8FF]' : ''}`} />
            </button>
          )}

          {listing.photoUrls && listing.photoUrls.length > 0 ? (
            <div className="absolute bottom-1.5 right-1.5 rounded-md bg-white/95 text-[#0F1B2D] dark:bg-black/85 dark:text-[#EAF2FF] px-1.5 py-0.5 text-[8px] font-mono border border-[#DCE7F7] dark:border-[#223250] shadow-2xs backdrop-blur-xs z-10">
              {listing.photoUrls.length} {listing.photoUrls.length === 1 ? 'photo' : 'photos'}
            </div>
          ) : listing.photoCount > 0 ? (
            <div className="absolute bottom-1.5 right-1.5 rounded-md bg-white/95 text-[#0F1B2D] dark:bg-black/85 dark:text-[#EAF2FF] px-1.5 py-0.5 text-[8px] font-mono border border-[#DCE7F7] dark:border-[#223250] shadow-2xs backdrop-blur-xs z-10">
              {listing.photoCount} photos
            </div>
          ) : null}
        </div>

        {/* Card Body */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F1B2D] group-hover:text-[#2A54BF] dark:text-[#EAF2FF] line-clamp-1 leading-snug dark:group-hover:text-[#6E9BF8] transition">
                {listing.title}
              </h3>
              <div className="text-right shrink-0">
                <div className="text-base font-extrabold text-[#2A54BF] dark:text-[#6E9BF8] leading-none">
                  {formatNaira(listing.annualRent)}
                </div>
                {category === 'REAL_ESTATE' && (
                  <div className="text-[10px] text-[#2E4A68] dark:text-[#7F9CC4] font-mono mt-0.5">/year</div>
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

            <div className="text-xs text-[#2E4A68] dark:text-[#7F9CC4] mt-1 flex items-center gap-1.5 truncate">
              <span className="text-[#2A54BF] dark:text-[#6E9BF8] font-medium">
                {category === 'CARS'
                  ? `${listing.details?.year || ''} ${listing.details?.make || ''} ${listing.details?.model || ''}`.trim() || 'Vehicle'
                  : category === 'REAL_ESTATE'
                    ? (PROPERTY_TYPE_LABELS[listing.propertyType] || listing.propertyType)
                    : (listing.details?.subcategory || categoryMeta.shortLabel)}
              </span>
              <span className="text-[#DCE7F7] dark:text-[#223250]">Â·</span>
              <span className="truncate">{listing.area}, {listing.city}</span>
            </div>

            {/* Badges row */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${status.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              {isAuction && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300">
                  <Gavel className="h-2.5 w-2.5" /> Auction · {formatAuctionTimeLeft(listing.details?.auctionEndsAt)}
                </Badge>
              )}
              {listing.physicallyVerified && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-[#DCE7F7] bg-[#EAF0FE] text-[#2A54BF] dark:border-[#223250] dark:text-[#6E9BF8] dark:bg-[#16233A]">
                  <ShieldCheck className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8]" /> Verified
                </Badge>
              )}
              {listing.fairPriceBadge && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-[#DCE7F7] bg-[#EAF0FE] text-[#2A54BF] dark:border-[#223250] dark:text-[#6E9BF8] dark:bg-[#16233A]">
                  <Sparkles className="h-2.5 w-2.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> Fair Price
                </Badge>
              )}
              {listing.has360Tour && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-[#DCE7F7] bg-[#F6F9FF] text-[#0F1B2D] dark:border-[#223250] dark:text-stone-300 dark:bg-[#0B1220]">
                  <Camera className="h-2.5 w-2.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> 360Â°
                </Badge>
              )}
            </div>
          </div>

          {/* Amenities & specs */}
          <div className="mt-2.5 pt-2 border-t border-[#DCE7F7]/70 dark:border-[#223250]/70 flex items-center justify-between gap-2 text-[10px] text-[#2E4A68] dark:text-[#7F9CC4]">
            {category === 'CARS' ? (
              <div className="flex flex-wrap items-center gap-2 truncate">
                {listing.details?.transmission && (
                  <span className="inline-flex items-center gap-1 text-[#0F1B2D] dark:text-[#EAF2FF] font-medium">
                    <Car className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8]" /> {listing.details.transmission}
                  </span>
                )}
                {listing.details?.fuelType && (
                  <span className="text-[#0F1B2D] dark:text-[#EAF2FF] font-medium">
                    {listing.details.fuelType}
                  </span>
                )}
                {listing.details?.condition && (
                  <span className="text-[#2A54BF] dark:text-[#6E9BF8] font-medium">
                    {listing.details.condition}
                  </span>
                )}
                {listing.details?.mileage ? (
                  <span>{Number(listing.details.mileage).toLocaleString()} km</span>
                ) : null}
              </div>
            ) : category === 'REAL_ESTATE' ? (
              <div className="flex flex-wrap items-center gap-2 truncate">
                {listing.bedrooms > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#0F1B2D] dark:text-[#EAF2FF] font-medium">
                    <Car className="h-3 w-3 text-[#2E4A68] dark:text-[#7F9CC4]" /> {listing.bedrooms} bed
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[#0F1B2D] dark:text-[#EAF2FF] font-medium">
                  <Toilet className="h-3 w-3 text-[#2E4A68] dark:text-[#7F9CC4]" /> {listing.bathrooms} bath
                </span>
                {listing.hasBorehole && (
                  <span className="inline-flex items-center gap-1 text-[#2A54BF] dark:text-[#6E9BF8] font-medium">
                    <Droplet className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8]" /> Water
                  </span>
                )}
                {listing.hasPrepaidMeter && (
                  <span className="inline-flex items-center gap-1 text-[#2A54BF] dark:text-[#6E9BF8] font-medium">
                    <Zap className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8]" /> Prepaid
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 truncate">
                {listing.details?.condition && (
                  <span className="inline-flex items-center gap-1 text-[#3B6FE0] dark:text-[#7FA8FF] font-medium">
                    <Tag className="h-3 w-3" /> {listing.details.condition}
                  </span>
                )}
                {listing.details?.brand && (
                  <span className="text-[#0F1B2D] dark:text-[#EAF2FF] font-medium">
                    {listing.details.brand}
                  </span>
                )}
                {listing.details?.deliveryOption && (
                  <span className="inline-flex items-center gap-1 text-[#5F7291] dark:text-[#93A7C4]">
                    <Truck className="h-3 w-3" /> {listing.details.deliveryOption}
                  </span>
                )}
                {listing.details?.negotiable && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    Negotiable
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center text-[#2A54BF] hover:text-[#1E40AF] dark:text-[#6E9BF8] dark:group-hover:text-[#6E9BF8] font-semibold text-xs shrink-0">
              <span>{category === 'REAL_ESTATE' ? 'Inspect' : 'View'}</span>
              <ChevronRight className="h-3.5 w-3.5 ml-0.5 group-hover:translate-x-0.5 transition" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
