'use client'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Slider } from '@/components/ui/slider'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import { LISTING_CATEGORIES, MARKETPLACE_CATEGORIES, type MarketplaceBrowseCategory } from '@/lib/categories'
import { NIGERIA_STATES } from '@/lib/nigeria-states'
import { Filter, RotateCcw, X } from 'lucide-react'

export interface FilterState {
  city: string | null
  area: string | null
  propertyTypes: string[]
  conditions: string[]
  minRent: number
  maxRent: number
  statuses: string[]
  verifiedOnly: boolean
  featuredOnly: boolean
  fairPriceOnly: boolean
  has360: boolean
  hasVideo: boolean
  furnished: boolean
  hasBorehole: boolean
  hasPrepaidMeter: boolean
  hasInsideToilet: boolean
  hasCCTV: boolean
  hasGenerator: boolean
  hasWiFi: boolean
  sort: string
}

export const DEFAULT_FILTERS: FilterState = {
  city: null,
  area: null,
  propertyTypes: [],
  conditions: [],
  minRent: 0,
  // No effective price cap by default (slider bound varies by category;
  // this sentinel is above every bound, so nothing is price-excluded).
  maxRent: 100000000,
  statuses: ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION', 'RECENTLY_LET'],
  verifiedOnly: false,
  featuredOnly: false,
  fairPriceOnly: false,
  has360: false,
  hasVideo: false,
  furnished: false,
  hasBorehole: false,
  hasPrepaidMeter: false,
  hasInsideToilet: false,
  hasCCTV: false,
  hasGenerator: false,
  hasWiFi: false,
  sort: 'newest',
}

interface FilterPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  filters: FilterState
  onChange: (patch: Partial<FilterState>) => void
  onReset: () => void
  category?: MarketplaceBrowseCategory
  /** Switching category from inside the filter panel (same state as the pills row). */
  onCategoryChange?: (category: MarketplaceBrowseCategory) => void
  /** Condition values present in vehicle/item listings (for the Condition chips). */
  conditions?: string[]
}

const ALL_PROPERTY_TYPES = Object.keys(PROPERTY_TYPE_LABELS)
// Availability choices offered in the dropdown (Verified/Recently-let stay
// visible under "All statuses" but aren't separate choices).
const STATUS_OPTIONS = [
  { id: 'AVAILABLE', label: 'Available now' },
  { id: 'COMING_SOON', label: 'Coming soon' },
  { id: 'UNDER_INSPECTION', label: 'Under inspection' },
]

type AmenityKey =
  | 'hasBorehole'
  | 'hasPrepaidMeter'
  | 'hasInsideToilet'
  | 'hasGenerator'
  | 'hasCCTV'
  | 'hasWiFi'
  | 'furnished'

const AMENITY_OPTIONS: Array<{ key: AmenityKey; label: string }> = [
  { key: 'hasBorehole', label: 'Borehole running water' },
  { key: 'hasPrepaidMeter', label: 'Prepaid meter' },
  { key: 'hasInsideToilet', label: 'Private inside toilet' },
  { key: 'hasGenerator', label: 'Generator / inverter' },
  { key: 'hasCCTV', label: 'CCTV / security' },
  { key: 'hasWiFi', label: 'WiFi ready' },
  { key: 'furnished', label: 'Furnished' },
]

export default function FilterPanel({
  open,
  onOpenChange,
  filters,
  onChange,
  onReset,
  category = 'ALL',
  onCategoryChange,
  conditions,
}: FilterPanelProps) {
  const activeCount = countActive(filters)
  const isRealEstate = category === 'REAL_ESTATE'
  // Searchable-state input is uncontrolled (keyed by the selected state) so
  // partial typing isn't cleared before an exact match is picked.
  const selectedAmenityKey = AMENITY_OPTIONS.find((o) => filters[o.key])?.key || ''
  // Price slider bound per category (houses rent-scale, vehicles/items higher).
  const priceBound =
    category === 'REAL_ESTATE' ? 2000000 : category === 'CARS' || category === 'ALL' ? 100000000 : 10000000
  const priceStep = priceBound >= 100000000 ? 500000 : priceBound >= 10000000 ? 50000 : 25000
  const priceRangeLabel = `NGN ${Number(filters.minRent || 0).toLocaleString()} \u2014 ${
    filters.maxRent >= priceBound ? 'No max' : `NGN ${Number(filters.maxRent || 0).toLocaleString()}`
  }`

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-full sm:max-w-md overflow-y-auto p-0 bg-white dark:bg-[#101A2B] border-r border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] transition-colors">
        <SheetHeader className="px-5 pt-5 pb-3 sticky top-0 bg-white/95 dark:bg-[#101A2B]/95 backdrop-blur-md z-10 border-b border-[#DCE7F7] dark:border-[#223250]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />
              <SheetTitle className="text-lg font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                Filter Listings
              </SheetTitle>
            </div>
            <div className="flex items-center gap-2 pr-6">
              {activeCount > 0 && (
                <Badge className="bg-[#EAF0FE] text-[#2A54BF] border border-[#DCE7F7] dark:bg-[#16233A] dark:text-[#6E9BF8] dark:border-[#223250] text-xs">
                  {activeCount} active
                </Badge>
              )}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-1 rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                title="Close filters"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <SheetDescription className="text-xs text-[#2E4A68] dark:text-[#7F9CC4]">
            Refine by location, price, availability and more — for every category.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="h-[calc(100vh-140px)] px-5 py-4">
          {/* Category */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">Category</h4>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[{ id: 'ALL' as MarketplaceBrowseCategory, label: 'All' }, ...LISTING_CATEGORIES.map((id) => ({ id: id as MarketplaceBrowseCategory, label: MARKETPLACE_CATEGORIES[id].shortLabel }))].map((opt) => {
                const selected = category === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onCategoryChange?.(opt.id)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? 'border-[#3B6FE0] bg-[#EAF0FE] text-[#2A54BF] shadow-xs dark:border-[#2E5CCB] dark:bg-[#16233A] dark:text-[#6E9BF8]'
                        : 'border-[#DCE7F7] bg-[#F6F9FF] text-[#1E3355] hover:bg-[#EAF1FC] dark:border-[#223250] dark:bg-[#0B1220] dark:text-slate-300 dark:hover:bg-[#14213A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </section>

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Sort */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">Sort by</h4>
            <select
              value={filters.sort}
              onChange={(e) => onChange({ sort: e.target.value })}
              className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] px-3 text-xs"
            >
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </section>

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Location: searchable Nigerian-states dropdown (compact) */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">Location</h4>
            <div className="relative">
              <Input
                key={filters.city ?? 'all'}
                list="filter-state-options"
                defaultValue={filters.city ?? ''}
                onChange={(e) => {
                  const typed = e.target.value
                  const match = NIGERIA_STATES.find((s) => s.name.toLowerCase() === typed.trim().toLowerCase())
                  onChange({ city: match ? match.name : null })
                }}
                placeholder="Search state (All Nigeria)"
                className="h-9 pr-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
              />
              <datalist id="filter-state-options">
                {NIGERIA_STATES.map((s) => (
                  <option key={s.name} value={s.name} />
                ))}
              </datalist>
              {filters.city && (
                <button
                  type="button"
                  onClick={() => onChange({ city: null })}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 cursor-pointer"
                  title="Clear location"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </section>

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Price */}
          <section className="mb-5">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4]">
                Price
              </h4>
              <div className="text-xs font-mono font-bold text-[#2A54BF] dark:text-[#6E9BF8]">{priceRangeLabel}</div>
            </div>
            <Slider
              value={[Math.min(filters.minRent, priceBound), Math.min(filters.maxRent, priceBound)]}
              min={0}
              max={priceBound}
              step={priceStep}
              onValueChange={(v) => onChange({ minRent: v[0], maxRent: v[1] })}
              className="my-3"
            />
            {/* Direct Input for typing in budget */}
            <div className="grid grid-cols-2 gap-2.5 mt-2">
              <div>
                <label className="text-[10px] font-bold text-[#2E4A68] dark:text-[#7F9CC4] uppercase block mb-1">
                  Min Price (NGN)
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#2E4A68] dark:text-[#7F9CC4] pointer-events-none">
                    NGN
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step={10000}
                    value={filters.minRent === 0 ? '' : filters.minRent}
                    placeholder="0"
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0)
                      onChange({ minRent: val })
                    }}
                    className="h-9 pl-11 pr-2 text-xs font-mono bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#2E4A68] dark:text-[#7F9CC4] uppercase block mb-1">
                  Max Price (NGN)
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#2E4A68] dark:text-[#7F9CC4] pointer-events-none">
                    NGN
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step={10000}
                    value={filters.maxRent >= priceBound ? '' : filters.maxRent}
                    placeholder="No max"
                    onChange={(e) => {
                      const val = e.target.value === '' ? priceBound : Math.max(0, parseInt(e.target.value, 10) || 0)
                      onChange({ maxRent: val })
                    }}
                    className="h-9 pl-11 pr-2 text-xs font-mono bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                </div>
              </div>
            </div>
          </section>

          {isRealEstate && (
            <>
              <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

              {/* Property type */}
              <section className="mb-5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2.5">
                  Lodge Type
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_PROPERTY_TYPES.map((t) => {
                    const checked = filters.propertyTypes.includes(t)
                    return (
                      <label
                        key={t}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer transition ${
                          checked
                            ? 'border-[#3B6FE0] bg-[#EAF0FE] text-[#2A54BF] dark:border-[#2E5CCB] dark:bg-[#16233A] dark:text-[#6E9BF8]'
                            : 'border-[#DCE7F7] bg-[#F6F9FF] text-[#1E3355] hover:bg-[#EAF1FC] dark:border-[#223250] dark:bg-[#0B1220] dark:text-slate-300 dark:hover:bg-[#14213A]'
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => {
                            const next = checked
                              ? filters.propertyTypes.filter((x) => x !== t)
                              : [...filters.propertyTypes, t]
                            onChange({ propertyTypes: next })
                          }}
                        />
                        <span className="truncate">{PROPERTY_TYPE_LABELS[t]}</span>
                      </label>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          {!isRealEstate && conditions && conditions.length > 0 && (
            <>
              <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

              {/* Condition (vehicles & marketplace items; adapts to the selected category) */}
              <section className="mb-5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">
                  Condition
                </h4>
                <select
                  value={filters.conditions[0] || ''}
                  onChange={(e) => onChange({ conditions: e.target.value ? [e.target.value] : [] })}
                  className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] px-3 text-xs"
                >
                  <option value="">Any condition</option>
                  {conditions.map((cond) => (
                    <option key={cond} value={cond}>
                      {cond}
                    </option>
                  ))}
                </select>
              </section>
            </>
          )}

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Availability status (compact dropdown) */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">
              Availability Status
            </h4>
            <select
              value={
                filters.statuses.length === 1 && STATUS_OPTIONS.some((o) => o.id === filters.statuses[0])
                  ? filters.statuses[0]
                  : 'ALL'
              }
              onChange={(e) => {
                const v = e.target.value
                onChange({ statuses: v === 'ALL' ? [...DEFAULT_FILTERS.statuses] : [v] })
              }}
              className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] px-3 text-xs"
            >
              <option value="ALL">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </section>

          {isRealEstate && (
            <>
          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Amenities & Infrastructure (houses only) */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-3">
              Essential Amenities
            </h4>
            <select
              value={selectedAmenityKey}
              onChange={(e) => {
                const chosen = e.target.value as AmenityKey | ''
                const patch: Partial<FilterState> = {}
                AMENITY_OPTIONS.forEach((o) => {
                  patch[o.key] = o.key === chosen
                })
                onChange(patch)
              }}
              className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] px-3 text-xs"
            >
              <option value="">Any (no requirement)</option>
              {AMENITY_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </section>
            </>
          )}
        </ScrollArea>

        {/* Footer actions */}
        <div className="p-4 border-t border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#101A2B] flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onReset}
            className="flex-1 border-[#DCE7F7] bg-[#F6F9FF] text-[#1E3355] hover:bg-[#EAF1FC] dark:border-[#223250] dark:bg-[#0B1220] dark:text-slate-300 dark:hover:bg-[#14213A] text-xs h-9 shadow-xs"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset all
          </Button>
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="flex-1 btn-blue-luxe hover:brightness-105 text-white font-semibold text-xs h-9 shadow-md shadow-[#3B6FE0]/20"
          >
            Apply Filters
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function countActive(filters: FilterState): number {
  let c = 0
  if (filters.city !== null) c++
  if (filters.propertyTypes.length > 0) c += filters.propertyTypes.length
  if (filters.conditions.length > 0) c += filters.conditions.length
  if (filters.minRent > 0 || filters.maxRent < DEFAULT_FILTERS.maxRent) c++
  if (filters.statuses.length < 5) c++
  if (filters.verifiedOnly) c++
  if (filters.featuredOnly) c++
  if (filters.fairPriceOnly) c++
  if (filters.has360) c++
  if (filters.hasVideo) c++
  if (filters.furnished) c++
  if (filters.hasBorehole) c++
  if (filters.hasPrepaidMeter) c++
  if (filters.hasInsideToilet) c++
  if (filters.hasCCTV) c++
  if (filters.hasGenerator) c++
  if (filters.hasWiFi) c++
  return c
}
