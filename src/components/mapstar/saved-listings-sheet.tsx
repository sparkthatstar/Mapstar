'use client'

import { useRef, type ComponentType } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MockListing, formatNaira, PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import { getCategoryMeta, normalizeCategory, type ListingCategoryType } from '@/lib/categories'
import {
  Bookmark,
  Building2,
  Car,
  Package,
  Trash2,
  ExternalLink,
  ShieldCheck,
  MapPin,
  X,
} from 'lucide-react'

/**
 * Snapshot of a listing captured at save time and persisted alongside its id.
 * Used to render the entry while the listings load is still pending. Once a
 * load succeeds, entries whose listing was deleted are pruned by the caller
 * and never reach this sheet â€” deleted listings do not remain saved.
 */
export interface StoredSavedListing {
  id: string
  category?: ListingCategoryType
  title?: string
  area?: string
  city?: string
  annualRent?: number
  photoUrl?: string
}

/**
 * One saved entry, resolved against the currently loaded listings:
 * - `listing`: the listing still exists (may be sold/let â€” see status)
 * - `unavailable`: not in the loaded data and no successful load has confirmed
 *   entries yet. `pending` is true until the listings load has settled, so
 *   entries are not prematurely labelled unavailable while the initial fetch
 *   is in flight. After a successful load the caller prunes deleted entries,
 *   so this kind only renders transiently (or if the load failed).
 */
export type SavedListingEntry =
  | { kind: 'listing'; listing: MockListing }
  | { kind: 'unavailable'; id: string; pending: boolean; snapshot: StoredSavedListing }

interface SavedListingsSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  savedEntries: SavedListingEntry[]
  onSelectListing: (id: string) => void
  onRemoveSaved: (id: string) => void
  onClearAll?: () => void
}

type IconType = ComponentType<{ className?: string }>

function entryCategory(entry: SavedListingEntry): ListingCategoryType | undefined {
  if (entry.kind === 'listing') return entry.listing.category ?? 'REAL_ESTATE'
  return entry.snapshot.category
}

function isSoldListing(listing: MockListing): boolean {
  return listing.status === 'RECENTLY_LET' || (listing.status as string) === 'DELISTED'
}

function SectionHeader({ icon: Icon, label, count }: { icon: IconType; label: string; count: number }) {
  return (
    <div className="flex items-center gap-2 pb-1">
      <Icon className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />
      <h5 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F1B2D] dark:text-[#EAF2FF]">
        {label}
      </h5>
      <span className="text-[10px] font-bold px-1.5 py-0 rounded-full bg-[#EAF0FE] dark:bg-[#16233A] text-[#2A54BF] dark:text-[#6E9BF8]">
        {count}
      </span>
    </div>
  )
}

function SoldBadge() {
  return (
    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
      No longer available / Sold
    </span>
  )
}

export default function SavedListingsSheet({
  open,
  onOpenChange,
  savedEntries,
  onSelectListing,
  onRemoveSaved,
  onClearAll,
}: SavedListingsSheetProps) {
  // Single source of truth for every count shown in this sheet.
  const totalCount = savedEntries.length

  const houseEntries = savedEntries.filter((e) => entryCategory(e) === 'REAL_ESTATE')
  const vehicleEntries = savedEntries.filter((e) => entryCategory(e) === 'CARS')
  const itemEntries = savedEntries.filter((e) => {
    const cat = entryCategory(e)
    return cat !== undefined && cat !== 'REAL_ESTATE' && cat !== 'CARS'
  })
  // Deleted listings saved before snapshots existed have no known category.
  const unknownEntries = savedEntries.filter((e) => entryCategory(e) === undefined)

  const renderListingCard = (listing: MockListing) => {
    const cat = normalizeCategory(listing.category)
    const isCar = cat === 'CARS'
    const sold = isSoldListing(listing)
    const typeLabel = isCar
      ? `${listing.details?.year || ''} ${listing.details?.make || ''} ${listing.details?.model || ''}`.trim() || 'Vehicle'
      : cat === 'REAL_ESTATE'
        ? PROPERTY_TYPE_LABELS[listing.propertyType] || 'House'
        : listing.details?.subcategory || getCategoryMeta(cat).shortLabel

    return (
      <div
        key={listing.id}
        className={`group relative rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF]/50 dark:bg-[#0B1220]/50 hover:bg-[#F6F9FF] dark:hover:bg-[#101A2B] p-3 transition-all duration-200 hover:shadow-md hover:border-[#3B6FE0]/50 flex gap-3 ${
          sold ? 'opacity-60' : ''
        }`}
      >
        {/* Thumbnail */}
        <div
          onClick={() => !sold && onSelectListing(listing.id)}
          className={`relative h-20 w-20 sm:h-22 sm:w-22 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 shrink-0 border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center ${
            sold ? 'cursor-default' : 'cursor-pointer'
          }`}
        >
          {listing.photoUrls && listing.photoUrls[0] ? (
            <img
              src={listing.photoUrls[0]}
              alt={listing.title}
              loading="lazy"
              decoding="async"
              className={`h-full w-full object-cover group-hover:scale-105 transition-transform duration-300 ${sold ? 'grayscale' : ''}`}
            />
          ) : isCar ? (
            <Car className="h-8 w-8 text-[#2A54BF]/40" />
          ) : (
            <Building2 className="h-8 w-8 text-[#2A54BF]/40" />
          )}

          {listing.status === 'VERIFIED' && (
            <div className="absolute top-1 left-1 rounded bg-[#3B6FE0] text-white p-0.5 shadow-xs">
              <ShieldCheck className="h-3 w-3" />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1">
              <h4
                onClick={() => !sold && onSelectListing(listing.id)}
                className={`text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] truncate ${
                  sold ? '' : 'group-hover:text-[#2A54BF] dark:group-hover:text-[#6E9BF8] cursor-pointer'
                }`}
              >
                {listing.title}
              </h4>
              <button
                type="button"
                onClick={() => onRemoveSaved(listing.id)}
                className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                title="Remove from saved"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="text-[11px] text-[#2E4A68] dark:text-[#7F9CC4] flex items-center gap-1 mt-0.5 truncate">
              <MapPin className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8] shrink-0" />
              <span className="truncate">{listing.area}, {listing.city}</span>
            </div>

            <div className="flex items-center gap-1.5 mt-1">
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#EAF0FE] dark:bg-[#16233A] text-[#2A54BF] dark:text-[#6E9BF8]">
                {typeLabel}
              </span>
              {sold && <SoldBadge />}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 mt-2 pt-1 border-t border-[#DCE7F7]/60 dark:border-[#223250]/60">
            <div className="text-xs font-extrabold text-[#2A54BF] dark:text-[#6E9BF8]">
              {formatNaira(listing.annualRent)}
              {!isCar && (
                <span className="text-[9px] font-normal text-[#2E4A68] dark:text-[#7F9CC4]"> /yr</span>
              )}
            </div>

            {sold ? (
              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Unavailable</span>
            ) : (
              <Button
                size="sm"
                onClick={() => onSelectListing(listing.id)}
                className="h-6 px-2 text-[10px] font-bold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white rounded-lg cursor-pointer flex items-center gap-1"
              >
                <span>View</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const renderUnavailableCard = (entry: Extract<SavedListingEntry, { kind: 'unavailable' }>) => {
    const snapshot = entry.snapshot
    const isCar = snapshot.category === 'CARS'
    const location = [snapshot.area, snapshot.city].filter(Boolean).join(', ')
    const sold = !entry.pending

    return (
      <div
        key={entry.id}
        className={`group relative rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF]/50 dark:bg-[#0B1220]/50 p-3 transition-all duration-200 flex gap-3 ${
          sold ? 'opacity-60' : ''
        }`}
      >
        {/* Thumbnail */}
        <div className="relative h-20 w-20 sm:h-22 sm:w-22 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 shrink-0 border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center">
          {snapshot.photoUrl ? (
            <img
              src={snapshot.photoUrl}
              alt={snapshot.title || 'Saved listing'}
              loading="lazy"
              decoding="async"
              className={`h-full w-full object-cover ${sold ? 'grayscale' : ''}`}
            />
          ) : isCar ? (
            <Car className="h-8 w-8 text-[#2A54BF]/40" />
          ) : snapshot.category === 'REAL_ESTATE' ? (
            <Building2 className="h-8 w-8 text-[#2A54BF]/40" />
          ) : (
            <Bookmark className="h-8 w-8 text-[#2A54BF]/40" />
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1">
              <h4 className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
                {snapshot.title || 'Saved listing'}
              </h4>
              <button
                type="button"
                onClick={() => onRemoveSaved(entry.id)}
                className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                title="Remove from saved"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="text-[11px] text-[#2E4A68] dark:text-[#7F9CC4] flex items-center gap-1 mt-0.5 truncate">
              <MapPin className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8] shrink-0" />
              <span className="truncate">
                {location || (entry.pending ? 'Loading listing detailsâ€¦' : 'This listing was deleted or is no longer listed.')}
              </span>
            </div>

            {sold && (
              <div className="flex items-center gap-1.5 mt-1">
                <SoldBadge />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 mt-2 pt-1 border-t border-[#DCE7F7]/60 dark:border-[#223250]/60">
            <div className="text-xs font-extrabold text-[#2A54BF] dark:text-[#6E9BF8]">
              {typeof snapshot.annualRent === 'number' && (
                <>
                  {formatNaira(snapshot.annualRent)}
                  {!isCar && snapshot.category === 'REAL_ESTATE' && (
                    <span className="text-[9px] font-normal text-[#2E4A68] dark:text-[#7F9CC4]"> /yr</span>
                  )}
                </>
              )}
            </div>

            {sold && (
              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Unavailable</span>
            )}
          </div>
        </div>
      </div>
    )
  }

  const renderEntry = (entry: SavedListingEntry) =>
    entry.kind === 'listing' ? renderListingCard(entry.listing) : renderUnavailableCard(entry)

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        onTouchStart={(e) => {
          const t = e.touches[0]
          if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY }
        }}
        onTouchEnd={(e) => {
          if (!swipeStartRef.current) return
          const t = e.changedTouches[0]
          if (t) {
            const dx = t.clientX - swipeStartRef.current.x
            const dy = t.clientY - swipeStartRef.current.y
            if (dx < -55 && Math.abs(dx) > Math.abs(dy)) {
              onOpenChange(false)
            }
          }
          swipeStartRef.current = null
        }}
        className="w-full sm:max-w-md p-0 flex flex-col bg-white dark:bg-[#0B1322] border-r border-[#DCE7F7] dark:border-[#223250] touch-pan-y"
      >
        {/* Header */}
        <SheetHeader className="p-4 sm:p-5 border-b border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF]/60 dark:bg-[#0B1220]/60 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white flex items-center justify-center shadow-md shadow-[#3B6FE0]/20">
                <Bookmark className="h-4.5 w-4.5 fill-[#F5E3A8] text-[#F5E3A8]" />
              </div>
              <div>
                <SheetTitle className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF] flex items-center gap-2">
                  <span>Saved Listings</span>
                  {totalCount > 0 && (
                    <Badge className="bg-[#3B6FE0] dark:bg-[#2E5CCB] text-white text-[10px] font-bold px-1.5 py-0">
                      {totalCount}
                    </Badge>
                  )}
                </SheetTitle>
                <SheetDescription className="text-xs text-[#2E4A68] dark:text-[#7F9CC4]">
                  Your bookmarked houses, vehicles &amp; marketplace items
                </SheetDescription>
              </div>
            </div>

            {totalCount > 0 && onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline mr-4 cursor-pointer"
                title="Remove all saved listings"
              >
                Clear all
              </button>
            )}
          </div>
        </SheetHeader>

        {/* Saved Listings Content */}
        <ScrollArea className="flex-1 p-4 sm:p-5">
          {totalCount === 0 ? (
            <div className="py-16 text-center max-w-xs mx-auto space-y-3">
              <div className="h-14 w-14 rounded-3xl bg-[#EAF0FE] dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center mx-auto text-[#2A54BF] dark:text-[#6E9BF8] shadow-sm">
                <Bookmark className="h-6 w-6" />
              </div>
              <h4 className="text-sm font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                No saved listings yet
              </h4>
              <p className="text-xs text-[#2E4A68] dark:text-[#7F9CC4] leading-relaxed">
                When browsing houses or vehicles, tap the <strong className="text-[#2A54BF] dark:text-[#6E9BF8]">&apos;Save&apos;</strong> button to keep listings here for quick comparison and easy inspection booking.
              </p>
            </div>
          ) : (
            <div className="space-y-6 pb-8">
              {houseEntries.length > 0 && (
                <section>
                  <SectionHeader icon={Building2} label="Houses" count={houseEntries.length} />
                  <div className="space-y-3 pt-2">
                    {houseEntries.map(renderEntry)}
                  </div>
                </section>
              )}

              {vehicleEntries.length > 0 && (
                <section>
                  <SectionHeader icon={Car} label="Vehicles" count={vehicleEntries.length} />
                  <div className="space-y-3 pt-2">
                    {vehicleEntries.map(renderEntry)}
                  </div>
                </section>
              )}

              {itemEntries.length > 0 && (
                <section>
                  <SectionHeader icon={Package} label="Marketplace Items" count={itemEntries.length} />
                  <div className="space-y-3 pt-2">
                    {itemEntries.map(renderEntry)}
                  </div>
                </section>
              )}

              {unknownEntries.length > 0 && (
                <section>
                  <SectionHeader icon={Bookmark} label="No longer available" count={unknownEntries.length} />
                  <div className="space-y-3 pt-2">
                    {unknownEntries.map(renderEntry)}
                  </div>
                </section>
              )}
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
