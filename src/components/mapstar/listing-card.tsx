'use client'

import { Badge } from '@/components/ui/badge'
import { Star, Shield, ShieldCheck, Video, Camera, Droplet, Zap, Toilet, Wifi, Car, Sparkles, Building2, ChevronRight, Bookmark } from 'lucide-react'
import { MockListing, formatNaira, PROPERTY_TYPE_LABELS } from '@/lib/mock-data'

interface ListingCardProps {
  listing: MockListing
  selected: boolean
  onSelect: (id: string) => void
  isSaved?: boolean
  onToggleSave?: (id: string) => void
}

const STATUS_LABEL: Record<string, { label: string; color: string; dot: string }> = {
  AVAILABLE: {
    label: 'Available Now',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/50',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  COMING_SOON: {
    label: 'Coming Soon',
    color: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/50',
    dot: 'bg-amber-500 dark:bg-amber-400',
  },
  UNDER_INSPECTION: {
    label: 'In Inspection',
    color: 'bg-amber-100/70 text-amber-900 border-amber-200 dark:bg-[#16233A] dark:text-amber-300 dark:border-[#223250]',
    dot: 'bg-amber-600 dark:bg-amber-400',
  },
  RECENTLY_LET: {
    label: 'Recently Let',
    color: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800',
    dot: 'bg-slate-400 dark:bg-slate-500',
  },
  VERIFIED: {
    label: 'Verified Lodge',
    color: 'bg-[#F6F9FF] text-[#3B6FE0] border-[#DCE7F7] dark:bg-[#16233A] dark:text-[#7FA8FF] dark:border-[#223250]',
    dot: 'bg-[#3B6FE0] dark:bg-[#7FA8FF]',
  },
}

export default function ListingCard({ listing, selected, onSelect, isSaved = false, onToggleSave }: ListingCardProps) {
  const status = STATUS_LABEL[listing.status] ?? STATUS_LABEL.AVAILABLE

  return (
    <div
      onClick={() => onSelect(listing.id)}
      className={`group w-full text-left rounded-xl border p-3.5 transition-all duration-200 cursor-pointer ${
        selected
          ? 'bg-white border-[#3B6FE0] ring-1 ring-[#C9A227]/60 shadow-[0_10px_30px_-18px_rgba(201,162,39,0.55)] dark:bg-[#16233A] dark:border-[#2E5CCB] dark:ring-[#C9A227]/50 dark:shadow-xl dark:shadow-[#16233A]/50 -translate-y-0.5'
          : 'bg-white border-[#E6EDF9] shadow-2xs hover:bg-white hover:border-[#C9A227]/55 hover:shadow-[0_14px_34px_-24px_rgba(13,26,46,0.45)] hover:-translate-y-0.5 dark:bg-[#101A2B] dark:border-[#223250] dark:hover:bg-[#14213A] dark:hover:border-[#C9A227]/45 dark:hover:shadow-lg dark:hover:shadow-black/60'
      }`}
    >
      <div className="flex gap-3.5">
        {/* Modern Responsive Thumbnail */}
        <div className="relative h-26 w-26 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#F6F9FF] via-[#EAF1FC] to-[#F6F9FF] dark:from-[#0B1220] dark:via-[#101A2B] dark:to-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center">
          {listing.photoUrls && listing.photoUrls[0] ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={listing.photoUrls[0]}
              alt={listing.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <Building2 className="h-9 w-9 text-[#3B6FE0]/30 dark:text-[#7FA8FF]/30 group-hover:text-[#3B6FE0] dark:group-hover:text-[#7FA8FF] group-hover:scale-105 transition duration-300" />
          )}

          {listing.featured && (
            <div className="absolute top-1.5 left-1.5 rounded bg-gradient-to-r from-[#E4C35A] via-[#C9A227] to-[#B08A1E] px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider text-[#3D2E05] shadow-md shadow-[#C9A227]/40 z-10">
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
                  ? 'bg-amber-100 text-[#3B6FE0] dark:bg-[#16233A] dark:text-amber-400 shadow-sm opacity-100 scale-105'
                  : 'bg-white/80 dark:bg-black/60 text-slate-500 hover:text-[#3B6FE0] dark:hover:text-amber-400 opacity-75 hover:opacity-100'
              }`}
              title={isSaved ? 'Remove from saved lodges' : 'Save lodge'}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#3B6FE0] dark:fill-amber-400' : ''}`} />
            </button>
          )}

          {listing.photoUrls && listing.photoUrls.length > 0 ? (
            <div className="absolute bottom-1.5 right-1.5 rounded-md bg-white/95 text-[#1E3355] dark:bg-black/85 dark:text-amber-100/90 px-1.5 py-0.5 text-[8px] font-mono border border-[#DCE7F7] dark:border-[#223250] shadow-2xs backdrop-blur-xs z-10">
              {listing.photoUrls.length} {listing.photoUrls.length === 1 ? 'photo' : 'photos'}
            </div>
          ) : listing.photoCount > 0 ? (
            <div className="absolute bottom-1.5 right-1.5 rounded-md bg-white/95 text-[#1E3355] dark:bg-black/85 dark:text-amber-100/90 px-1.5 py-0.5 text-[8px] font-mono border border-[#DCE7F7] dark:border-[#223250] shadow-2xs backdrop-blur-xs z-10">
              {listing.photoCount} photos
            </div>
          ) : null}
        </div>

        {/* Card Body */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F1B2D] group-hover:text-[#3B6FE0] dark:text-[#EAF2FF] line-clamp-1 leading-snug dark:group-hover:text-[#7FA8FF] transition">
                {listing.title}
              </h3>
              <div className="text-right shrink-0">
                <div className="text-base font-extrabold text-[#3B6FE0] dark:text-[#7FA8FF] leading-none">
                  {formatNaira(listing.annualRent)}
                </div>
                <div className="text-[10px] text-[#5F7291] dark:text-[#93A7C4] font-mono mt-0.5">/year</div>
              </div>
            </div>

            <div className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1 flex items-center gap-1.5 truncate">
              <span className="text-[#3B6FE0] dark:text-[#7FA8FF] font-medium">{PROPERTY_TYPE_LABELS[listing.propertyType]}</span>
              <span className="text-[#CBD8EA] dark:text-[#223250]">·</span>
              <span className="truncate">{listing.area}, {listing.city}</span>
            </div>

            {/* Badges row */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {/* Grade Badge */}
              {(() => {
                const grade = listing.grade || (listing.physicallyVerified ? 'GRADE_III' : 'GRADE_I')
                if (grade === 'GRADE_III') {
                  return (
                    <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/60 dark:text-emerald-300 dark:bg-emerald-950/40 font-bold">
                      <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Grade III (Confirmed)
                    </Badge>
                  )
                }
                if (grade === 'GRADE_II') {
                  return (
                    <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:text-amber-300 dark:bg-amber-950/40 font-semibold">
                      <ShieldCheck className="h-3 w-3 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Grade II (Verified)
                    </Badge>
                  )
                }
                return (
                  <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-800 dark:text-slate-300 dark:bg-slate-900/40 font-medium">
                    <Shield className="h-3 w-3 text-slate-500" /> Grade I
                  </Badge>
                )
              })()}

              <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${status.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              {listing.physicallyVerified && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:text-amber-300 dark:bg-amber-950/40">
                  <ShieldCheck className="h-3 w-3 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Verified
                </Badge>
              )}
              {listing.fairPriceBadge && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/50 dark:text-amber-300 dark:bg-amber-950/40">
                  <Sparkles className="h-2.5 w-2.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Fair Price
                </Badge>
              )}
              {listing.has360Tour && (
                <Badge variant="outline" className="h-5 text-[10px] gap-1 px-1.5 border-[#DCE7F7] bg-[#F6F9FF] text-[#1E3355] dark:border-[#223250] dark:text-slate-300 dark:bg-[#0B1220]">
                  <Camera className="h-2.5 w-2.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> 360°
                </Badge>
              )}
            </div>
          </div>

          {/* Amenities & specs */}
          <div className="mt-2.5 pt-2 border-t border-[#DCE7F7]/70 dark:border-[#223250]/70 flex items-center justify-between gap-2 text-[10px] text-[#5F7291] dark:text-[#93A7C4]">
            <div className="flex flex-wrap items-center gap-2 truncate">
              {listing.bedrooms > 0 && (
                <span className="inline-flex items-center gap-1 text-[#1E3355] dark:text-[#EAF2FF] font-medium">
                  <Car className="h-3 w-3 text-[#5F7291] dark:text-[#93A7C4]" /> {listing.bedrooms} bed
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[#1E3355] dark:text-[#EAF2FF] font-medium">
                <Toilet className="h-3 w-3 text-[#5F7291] dark:text-[#93A7C4]" /> {listing.bathrooms} bath
              </span>
              {listing.hasBorehole && (
                <span className="inline-flex items-center gap-1 text-[#3B6FE0] dark:text-[#7FA8FF] font-medium">
                  <Droplet className="h-3 w-3 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Water
                </span>
              )}
              {listing.hasPrepaidMeter && (
                <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300 font-medium">
                  <Zap className="h-3 w-3 text-amber-600 dark:text-amber-400" /> Prepaid
                </span>
              )}
            </div>

            <div className="flex items-center text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:group-hover:text-amber-200 font-semibold text-xs shrink-0">
              <span>Inspect</span>
              <ChevronRight className="h-3.5 w-3.5 ml-0.5 group-hover:translate-x-0.5 transition" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
