'use client'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MockListing, formatNaira, PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import {
  Bookmark,
  Building2,
  Trash2,
  ExternalLink,
  Shield,
  ShieldCheck,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react'

interface SavedListingsSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  savedListings: MockListing[]
  onSelectListing: (id: string) => void
  onRemoveSaved: (id: string) => void
  onClearAll?: () => void
}

export default function SavedListingsSheet({
  open,
  onOpenChange,
  savedListings,
  onSelectListing,
  onRemoveSaved,
  onClearAll,
}: SavedListingsSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-full sm:max-w-md p-0 flex flex-col bg-white dark:bg-[#090D18] border-r border-[#E5DAC8] dark:border-[#382618]"
      >
        {/* Header */}
        <SheetHeader className="p-4 sm:p-5 border-b border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2]/60 dark:bg-[#120C08]/60 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-gradient-to-br from-[#78350F] to-[#854D0E] text-white flex items-center justify-center shadow-md shadow-[#78350F]/20">
                <Bookmark className="h-4.5 w-4.5 fill-amber-200 text-amber-200" />
              </div>
              <div>
                <SheetTitle className="text-base font-bold text-[#271810] dark:text-[#FAF6F0] flex items-center gap-2">
                  <span>Saved Lodges</span>
                  {savedListings.length > 0 && (
                    <Badge className="bg-[#78350F] dark:bg-[#B45309] text-white text-[10px] font-bold px-1.5 py-0">
                      {savedListings.length}
                    </Badge>
                  )}
                </SheetTitle>
                <SheetDescription className="text-xs text-[#7C6859] dark:text-[#B8A598]">
                  Your bookmarked properties for quick review &amp; inspection
                </SheetDescription>
              </div>
            </div>

            {savedListings.length > 0 && onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline mr-4 cursor-pointer"
                title="Remove all saved lodges"
              >
                Clear all
              </button>
            )}
          </div>
        </SheetHeader>

        {/* Saved Listings Content */}
        <ScrollArea className="flex-1 p-4 sm:p-5">
          {savedListings.length === 0 ? (
            <div className="py-16 text-center max-w-xs mx-auto space-y-3">
              <div className="h-14 w-14 rounded-3xl bg-amber-50 dark:bg-[#2A1810] border border-amber-200 dark:border-[#523018] flex items-center justify-center mx-auto text-[#78350F] dark:text-[#E0904E] shadow-sm">
                <Bookmark className="h-6 w-6" />
              </div>
              <h4 className="text-sm font-bold text-[#271810] dark:text-[#FAF6F0]">
                No saved lodges yet
              </h4>
              <p className="text-xs text-[#7C6859] dark:text-[#B8A598] leading-relaxed">
                When browsing lodges, tap the <strong className="text-[#78350F] dark:text-amber-400">&apos;Save&apos;</strong> button to keep properties here for quick comparison and easy inspection booking.
              </p>
            </div>
          ) : (
            <div className="space-y-3 pb-8">
              {savedListings.map((listing) => (
                <div
                  key={listing.id}
                  className="group relative rounded-2xl border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2]/50 dark:bg-[#120C08]/50 hover:bg-[#FAF7F2] dark:hover:bg-[#1A120B] p-3 transition-all duration-200 hover:shadow-md hover:border-[#78350F]/50 flex gap-3"
                >
                  {/* Thumbnail */}
                  <div
                    onClick={() => onSelectListing(listing.id)}
                    className="relative h-20 w-20 sm:h-22 sm:w-22 rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-900 shrink-0 border border-[#E5DAC8] dark:border-[#382618] flex items-center justify-center cursor-pointer"
                  >
                    {listing.photoUrls && listing.photoUrls[0] ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={listing.photoUrls[0]}
                        alt={listing.title}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Building2 className="h-8 w-8 text-[#78350F]/40" />
                    )}

                    {listing.status === 'VERIFIED' && (
                      <div className="absolute top-1 left-1 rounded bg-[#78350F] text-white p-0.5 shadow-xs">
                        <ShieldCheck className="h-3 w-3" />
                      </div>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <h4
                          onClick={() => onSelectListing(listing.id)}
                          className="text-xs font-bold text-[#271810] dark:text-[#FAF6F0] truncate group-hover:text-[#78350F] dark:group-hover:text-amber-400 cursor-pointer"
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

                      <div className="text-[11px] text-[#7C6859] dark:text-[#B8A598] flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="h-3 w-3 text-[#78350F] dark:text-amber-400 shrink-0" />
                        <span className="truncate">{listing.area}, {listing.city}</span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-[#78350F] dark:text-amber-300">
                          {PROPERTY_TYPE_LABELS[listing.propertyType] || 'Lodge'}
                        </span>
                        {listing.grade && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                            {listing.grade}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-2 pt-1 border-t border-[#E5DAC8]/60 dark:border-[#382618]/60">
                      <div className="text-xs font-extrabold text-[#78350F] dark:text-[#E0904E]">
                        {formatNaira(listing.annualRent)}
                        <span className="text-[9px] font-normal text-[#7C6859] dark:text-[#B8A598]"> /yr</span>
                      </div>

                      <Button
                        size="sm"
                        onClick={() => onSelectListing(listing.id)}
                        className="h-6 px-2 text-[10px] font-bold bg-[#78350F] hover:bg-[#854D0E] dark:bg-[#B45309] text-white rounded-lg cursor-pointer flex items-center gap-1"
                      >
                        <span>View</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
