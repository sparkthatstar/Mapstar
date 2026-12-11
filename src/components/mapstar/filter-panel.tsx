'use client'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import type { MarketplaceBrowseCategory } from '@/lib/categories'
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
  /** Cities actually present in the current listings (falls back to Owerri/Enugu). */
  cities?: string[]
  /** Condition values present in vehicle/item listings (for the Condition chips). */
  conditions?: string[]
}

const ALL_PROPERTY_TYPES = Object.keys(PROPERTY_TYPE_LABELS)
const ALL_STATUSES = [
  { id: 'AVAILABLE', label: 'Available now' },
  { id: 'COMING_SOON', label: 'Coming soon' },
  { id: 'UNDER_INSPECTION', label: 'Under inspection' },
  { id: 'RECENTLY_LET', label: 'Recently let' },
  { id: 'VERIFIED', label: 'Verified by Mapstar' },
]

export default function FilterPanel({
  open,
  onOpenChange,
  filters,
  onChange,
  onReset,
  category = 'ALL',
  cities,
  conditions,
}: FilterPanelProps) {
  const activeCount = countActive(filters)
  const isRealEstate = category === 'REAL_ESTATE'
  const cityOptions = cities && cities.length > 0 ? cities : ['Owerri', 'Enugu']
  // Price slider bound per category (houses rent-scale, vehicles/items higher).
  const priceBound =
    category === 'REAL_ESTATE' ? 2000000 : category === 'CARS' || category === 'ALL' ? 100000000 : 10000000
  const priceStep = priceBound >= 100000000 ? 500000 : priceBound >= 10000000 ? 50000 : 25000
  const priceRangeLabel = `\u20A6${Number(filters.minRent || 0).toLocaleString()} \u2014 ${
    filters.maxRent >= priceBound ? 'No max' : `\u20A6${Number(filters.maxRent || 0).toLocaleString()}`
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

          {/* City */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2">Location</h4>
            <div className="flex flex-wrap gap-2">
              {[{ id: null, label: 'All cities' }, ...cityOptions.map((c) => ({ id: c as string | null, label: c }))].map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => onChange({ city: opt.id })}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    filters.city === opt.id
                      ? 'border-[#3B6FE0] bg-[#EAF0FE] text-[#2A54BF] shadow-xs dark:border-[#2E5CCB] dark:bg-[#16233A] dark:text-[#6E9BF8]'
                      : 'border-[#DCE7F7] bg-[#F6F9FF] text-[#1E3355] hover:bg-[#EAF1FC] dark:border-[#223250] dark:bg-[#0B1220] dark:text-slate-300 dark:hover:bg-[#14213A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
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
                  Min Price (â‚¦)
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#2E4A68] dark:text-[#7F9CC4] pointer-events-none">
                    â‚¦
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
                    className="h-9 pl-7 pr-2 text-xs font-mono bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#2E4A68] dark:text-[#7F9CC4] uppercase block mb-1">
                  Max Price (â‚¦)
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#2E4A68] dark:text-[#7F9CC4] pointer-events-none">
                    â‚¦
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
                    className="h-9 pl-7 pr-2 text-xs font-mono bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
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

              {/* Condition (vehicles & marketplace items) */}
              <section className="mb-5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2.5">
                  Condition
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {conditions.map((cond) => {
                    const checked = filters.conditions.includes(cond)
                    return (
                      <label
                        key={cond}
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
                              ? filters.conditions.filter((x) => x !== cond)
                              : [...filters.conditions, cond]
                            onChange({ conditions: next })
                          }}
                        />
                        <span className="truncate">{cond}</span>
                      </label>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Availability / Pin status */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-2.5">
              Availability Status
            </h4>
            <div className="space-y-2">
              {ALL_STATUSES.map((s) => {
                const checked = filters.statuses.includes(s.id)
                return (
                  <label key={s.id} className="flex items-center gap-2.5 text-xs text-[#1E3355] dark:text-[#EAF2FF] cursor-pointer hover:text-[#2A54BF] dark:hover:text-[#6E9BF8]">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => {
                        const next = checked
                          ? filters.statuses.filter((x) => x !== s.id)
                          : [...filters.statuses, s.id]
                        onChange({ statuses: next })
                      }}
                    />
                    <span>{s.label}</span>
                  </label>
                )
              })}
            </div>
          </section>

          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Trust & Verification */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-3">
              Trust & Verification
            </h4>
            <div className="space-y-3">
              <ToggleRow
                label="Mapstar verified only"
                desc="Physically verified places and approved sellers"
                checked={filters.verifiedOnly}
                onChange={(v) => onChange({ verifiedOnly: v })}
              />
              <ToggleRow
                label="Fair price only"
                desc="Rent is within Â±10% of local median"
                checked={filters.fairPriceOnly}
                onChange={(v) => onChange({ fairPriceOnly: v })}
              />
              <ToggleRow
                label="Featured only"
                desc="Highlighted listings"
                checked={filters.featuredOnly}
                onChange={(v) => onChange({ featuredOnly: v })}
              />
              <ToggleRow
                label="Has video"
                desc="Listings with a video walkthrough"
                checked={filters.hasVideo}
                onChange={(v) => onChange({ hasVideo: v })}
              />
              <ToggleRow
                label="Has 360° tour"
                desc="Listings with a 360° tour"
                checked={filters.has360}
                onChange={(v) => onChange({ has360: v })}
              />
            </div>
          </section>

          {(isRealEstate || category === 'ALL') && (
            <>
          <Separator className="my-4 bg-[#DCE7F7] dark:bg-[#223250]" />

          {/* Amenities & Infrastructure (houses only) */}
          <section className="mb-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-3">
              Essential Amenities
            </h4>
            <div className="space-y-3">
              <ToggleRow
                label="Borehole running water"
                desc="Private water source on premises"
                checked={filters.hasBorehole}
                onChange={(v) => onChange({ hasBorehole: v })}
              />
              <ToggleRow
                label="Prepaid meter installed"
                desc="Individual NEPA meter â€” no shared bill disputes"
                checked={filters.hasPrepaidMeter}
                onChange={(v) => onChange({ hasPrepaidMeter: v })}
              />
              <ToggleRow
                label="Private inside toilet"
                desc="En-suite bathroom â€” not shared"
                checked={filters.hasInsideToilet}
                onChange={(v) => onChange({ hasInsideToilet: v })}
              />
              <ToggleRow
                label="Generator / Inverter wiring"
                desc="Changeover switch installed"
                checked={filters.hasGenerator}
                onChange={(v) => onChange({ hasGenerator: v })}
              />
              <ToggleRow
                label="Furnished lodge"
                desc="Bed frame, wardrobe, and basic furniture included"
                checked={filters.furnished}
                onChange={(v) => onChange({ furnished: v })}
              />
              <ToggleRow
                label="WiFi connection ready"
                desc="Fibre or router installed"
                checked={filters.hasWiFi}
                onChange={(v) => onChange({ hasWiFi: v })}
              />
            </div>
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

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string
  desc: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex-1">
        <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] cursor-pointer">{label}</Label>
        <p className="text-[10px] text-[#2E4A68] dark:text-[#7F9CC4] mt-0.5">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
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
