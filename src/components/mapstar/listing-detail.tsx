'use client'

import { useState, useRef, useCallback } from 'react'
import { useBackNavigation } from '@/hooks/use-back-navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Star, Shield, ShieldCheck, Video, Camera, Droplet, Zap, Toilet, Wifi, Car, Sparkles,
  Home, MapPin, FileText, Calendar, CheckCircle2, AlertCircle, Building2, Navigation,
  ChevronLeft, ChevronRight, Bookmark, MessageSquare, Tag, Package, Truck, Gavel, Clock, Loader2,
  Maximize2, Minimize2,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { MockListing, formatNaira, PROPERTY_TYPE_LABELS } from '@/lib/mock-data'
import { getCategoryMeta, normalizeCategory } from '@/lib/categories'
import {
  formatAuctionTimeLeft,
  getAuctionMinimumBid,
  isAuctionEnded,
  isVehicleAuction,
  type VehicleBid,
} from '@/lib/auction'

interface ListingDetailProps {
  listing: MockListing | null
  open: boolean
  onOpenChange: (open: boolean) => void
  isSaved?: boolean
  onToggleSave?: (id: string) => void
  onMessageSeller?: (listing: MockListing) => void
  onViewSellerProfile?: (listing: MockListing) => void
  onViewInMap?: (listing: MockListing) => void
  onStartDeal?: (listing: MockListing) => void
  currentUser?: { id: string; fullName?: string | null; email?: string } | null
  onBidPlaced?: (listingId: string, annualRent: number, details: Record<string, any>) => void
  onRequireAuth?: () => void
  fees?: {
    successFee: number
    stampDuty: number
    memberServiceFee: number
    agreementFee: number
    totalMemberPays: number
    totalLandlordReceives: number
  } | null
}

export default function ListingDetail({ listing, open, onOpenChange, fees, isSaved = false, onToggleSave, onMessageSeller, onViewSellerProfile, onViewInMap, onStartDeal, currentUser, onBidPlaced, onRequireAuth }: ListingDetailProps) {
  const [activeMediaIdx, setActiveMediaIdx] = useState(0)
  const [fullscreenMedia, setFullscreenMedia] = useState(false)
  const touchStartXRef = useRef<number | null>(null)
  const [bidAmount, setBidAmount] = useState('')
  const [placingBid, setPlacingBid] = useState(false)

  const closeFullscreenMedia = useCallback(() => setFullscreenMedia(false), [])
  useBackNavigation(Boolean(open && fullscreenMedia && listing), closeFullscreenMedia)

  if (!listing) return null

  const category = normalizeCategory(listing.category)
  const categoryMeta = getCategoryMeta(category)
  const isAuction = category === 'CARS' && isVehicleAuction(listing.details)
  const minBid = isAuction ? getAuctionMinimumBid(listing.details) : 0
  const auctionEnded = isAuction ? isAuctionEnded(listing.details) : false
  const bidCount = Number(listing.details?.bidCount) || 0
  const bids: VehicleBid[] = Array.isArray(listing.details?.bids) ? listing.details.bids : []
  const isOwner = Boolean(currentUser?.id && listing.sellerId && currentUser.id === listing.sellerId)

  async function handlePlaceBid(amountToBid: number) {
    if (!listing) return
    if (!currentUser) {
      if (onRequireAuth) onRequireAuth()
      return
    }
    if (isOwner) {
      toast.info('You cannot bid on your own vehicle.')
      return
    }
    if (!Number.isFinite(amountToBid) || amountToBid < minBid) {
      toast.error(`Minimum bid is ${formatNaira(minBid)}.`)
      return
    }
    setPlacingBid(true)
    try {
      const res = await fetch('/api/listings/bid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: listing.id, amount: amountToBid }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to place bid')
      }
      toast.success(data.message || 'Bid placed successfully!')
      setBidAmount('')
      if (onBidPlaced) {
        onBidPlaced(listing.id, data.annualRent, data.details)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to place bid.')
    } finally {
      setPlacingBid(false)
    }
  }

  // Build unified media slides: photos followed by video if available
  const mediaItems: Array<{ type: 'image' | 'video'; url: string }> = []
  if (listing.photoUrls && listing.photoUrls.length > 0) {
    listing.photoUrls.forEach((url) => mediaItems.push({ type: 'image', url }))
  }
  if (listing.videoUrl) {
    mediaItems.push({ type: 'video', url: listing.videoUrl })
  }

  const currentMedia = mediaItems[activeMediaIdx] || mediaItems[0]

  const contactButtonLabel = 'Message Seller'

  // Status text only — listings are not color-coded by status.
  const statusColor =
    'bg-[#EAF0FE] text-[#2A54BF] border border-[#DCE7F7] dark:bg-[#16233A] dark:text-[#6E9BF8] dark:border-[#223250]'

  return (
    <>
    <Dialog
      open={open && !fullscreenMedia}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setFullscreenMedia(false)
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="max-w-3xl max-h-[92vh] p-0 overflow-hidden bg-white dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] shadow-2xl transition-colors [&>button]:z-40 [&>button]:bg-black/60 [&>button]:hover:bg-black/85 [&>button]:text-white [&>button]:p-1.5 [&>button]:rounded-full [&>button]:shadow-md">
        <ScrollArea className="max-h-[92vh]">
          {/* Unified Photo & Video walkthrough carousel / Header Banner */}
          <div
            onClick={() => mediaItems.length > 0 && setFullscreenMedia(true)}
            className="relative h-64 sm:h-76 bg-black border-b border-[#DCE7F7] dark:border-[#223250] overflow-hidden flex items-center justify-center group cursor-pointer"
          >
            {mediaItems.length > 0 ? (
              <>
                {currentMedia.type === 'video' ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation()
                      setFullscreenMedia(true)
                    }}
                    className="w-full h-full flex items-center justify-center bg-black cursor-pointer"
                  >
                    <video
                      key={currentMedia.url}
                      src={currentMedia.url}
                      controls
                      playsInline
                      preload="metadata"
                      onClick={(e) => {
                        e.stopPropagation()
                        setFullscreenMedia(true)
                      }}
                      className="w-full h-full max-h-76 object-contain cursor-pointer"
                    >
                      Your browser does not support the video tag.
                    </video>
                  </div>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={currentMedia.url}
                    alt={`${listing.title} - photo ${activeMediaIdx + 1}`}
                    loading="lazy"
                    decoding="async"
                    onClick={(e) => {
                      e.stopPropagation()
                      setFullscreenMedia(true)
                    }}
                    className="w-full h-full object-cover transition-all duration-300 cursor-pointer"
                  />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setFullscreenMedia(true)
                  }}
                  className="absolute bottom-3 right-3 h-8 px-2.5 rounded-full bg-black/65 hover:bg-black/85 text-white text-[11px] font-semibold flex items-center gap-1 backdrop-blur-md z-20 cursor-pointer"
                  title="View full screen"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Full Screen</span>
                </button>

                {/* Left & Right Carousel Controls */}
                {mediaItems.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setActiveMediaIdx((prev) => (prev > 0 ? prev - 1 : mediaItems.length - 1))
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-md transition cursor-pointer z-20 shadow-md"
                      title="Previous"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setActiveMediaIdx((prev) => (prev < mediaItems.length - 1 ? prev + 1 : 0))
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-md transition cursor-pointer z-20 shadow-md"
                      title="Next"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </>
            ) : (
              <Building2 className="h-20 w-20 text-[#2A54BF]/25 dark:text-[#6E9BF8]/30" />
            )}

            <div className={`absolute top-4 right-14 rounded-md px-2.5 py-1 text-xs font-semibold ${statusColor} z-10 shadow-sm backdrop-blur-xs`}>
              {listing.status.replace('_', ' ')}
            </div>
            <div className="absolute bottom-3 left-4 rounded-md bg-white/95 text-[#0F1B2D] dark:bg-black/85 dark:text-[#EAF2FF] px-2.5 py-1 text-[11px] font-mono border border-[#DCE7F7] dark:border-[#223250] shadow-xs backdrop-blur-md z-10 flex items-center gap-1.5">
              {currentMedia?.type === 'video' ? (
                <span className="flex items-center gap-1 text-[#2A54BF] dark:text-[#6E9BF8] font-bold">
                  <Video className="h-3.5 w-3.5" /> Video Walkthrough
                </span>
              ) : (
                <span>Photo {activeMediaIdx + 1} of {mediaItems.filter((m) => m.type === 'image').length}</span>
              )}
              <span>Â·</span>
              <span>{mediaItems.length} media items</span>
            </div>
          </div>

          {/* Thumbnail preview strip if multiple media exist */}
          {mediaItems.length > 1 && (
            <div className="px-6 pt-3 pb-2 flex items-center gap-2 overflow-x-auto bg-[#F6F9FF]/80 dark:bg-[#150E0A]/80 border-b border-[#DCE7F7]/60 dark:border-[#223250]/60">
              {mediaItems.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`relative h-12 w-16 sm:h-14 sm:w-20 rounded-md overflow-hidden shrink-0 border-2 transition cursor-pointer bg-slate-900 ${
                    activeMediaIdx === idx
                      ? 'border-[#3B6FE0] dark:border-[#7FA8FF] shadow-sm scale-102 ring-1 ring-[#3B6FE0]'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  {item.type === 'video' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B1220] text-[#6E9BF8]">
                      <Video className="h-4 w-4 mb-0.5" />
                      <span className="text-[8px] font-bold uppercase tracking-tight">Video</span>
                    </div>
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                    src={item.url}
                    alt={`Thumbnail ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="p-6">
            <DialogHeader className="mb-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex-1">
                  <DialogTitle className="text-xl sm:text-2xl font-bold text-[#0F1B2D] dark:text-[#EAF2FF] leading-tight">
                    {listing.title}
                  </DialogTitle>
                  <DialogDescription className="flex items-center gap-1.5 mt-1.5 text-sm text-[#2E4A68] dark:text-[#7F9CC4]">
                    <MapPin className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8] shrink-0" />
                    {listing.address}, {listing.area}, {listing.city} {listing.state}
                  </DialogDescription>
                </div>
                <div className="sm:text-right shrink-0">
                  <div className="text-2xl sm:text-3xl font-extrabold text-[#2A54BF] dark:text-[#6E9BF8]">
                    {formatNaira(listing.annualRent)}
                  </div>
                  <div className="text-xs text-[#2E4A68] dark:text-[#7F9CC4] font-mono">
                    {isAuction
                      ? bidCount > 0
                        ? `current bid (${bidCount} bid${bidCount === 1 ? '' : 's'})`
                        : 'starting bid'
                      : categoryMeta.priceLabel}
                  </div>
                </div>
              </div>
            </DialogHeader>

            {/* Badges */}
            <div className="flex flex-wrap gap-1.5 mb-5">
              {listing.fairPriceBadge && (
                <Badge variant="outline" className="gap-1 border-[#DCE7F7] bg-[#EAF0FE] text-[#2A54BF] dark:border-[#223250] dark:bg-[#16233A] dark:text-[#6E9BF8]">
                  <Sparkles className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> Fair Price Certified
                </Badge>
              )}
              {listing.has360Tour && (
                <Badge variant="outline" className="gap-1 border-[#DCE7F7] bg-[#F6F9FF] text-[#0F1B2D] dark:border-[#223250] dark:bg-[#0B1220] dark:text-stone-300">
                  <Camera className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> 360Â° Tour
                </Badge>
              )}
              {listing.hasVideoWalkthrough && (
                <Badge variant="outline" className="gap-1 border-[#DCE7F7] bg-[#F6F9FF] text-[#0F1B2D] dark:border-[#223250] dark:bg-[#0B1220] dark:text-stone-300">
                  <Video className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> Video Walkthrough
                </Badge>
              )}
            </div>

            <p className="text-sm text-[#0F1B2D] dark:text-[#EFE7DE] leading-relaxed mb-6">{listing.description}</p>

            {/* Specs grid */}
            {category === 'CARS' ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-6">
                  <Spec icon={<Car className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Make & Model" value={`${listing.details?.make || ''} ${listing.details?.model || ''}`.trim() || 'Vehicle'} />
                  <Spec icon={<Calendar className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Year" value={String(listing.details?.year || '—')} />
                  <Spec icon={<Sparkles className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Condition" value={String(listing.details?.condition || '—')} />
                  <Spec icon={<Zap className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Transmission" value={String(listing.details?.transmission || 'Automatic')} />
                  <Spec icon={<Droplet className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Fuel Type" value={String(listing.details?.fuelType || 'Petrol')} />
                  <Spec icon={<Navigation className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Mileage" value={listing.details?.mileage ? `${Number(listing.details.mileage).toLocaleString()} km` : 'Not specified'} />
                </div>

                {isAuction && (
                  <section className="mb-6 rounded-2xl border border-amber-300/80 dark:border-amber-700/50 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                          <Gavel className="h-4 w-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            Live Vehicle Auction
                          </h4>
                          <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            <span>{formatAuctionTimeLeft(listing.details?.auctionEndsAt)}</span>
                            {listing.details?.reservePrice ? (
                              <span>
                                · {Number(listing.annualRent) >= Number(listing.details.reservePrice) ? 'Reserve met' : 'Reserve not met'}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-amber-800/80 dark:text-amber-300/80">
                          Minimum Next Bid
                        </div>
                        <div className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                          {formatNaira(minBid)}
                        </div>
                      </div>
                    </div>

                    {!auctionEnded && !isOwner && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#2E4A68] dark:text-[#7F9CC4]">
                            ₦
                          </span>
                          <Input
                            type="number"
                            min={minBid}
                            step={Number(listing.details?.bidIncrement) || 50000}
                            placeholder={`Enter ${minBid.toLocaleString()} or more`}
                            value={bidAmount}
                            onChange={(e) => setBidAmount(e.target.value)}
                            className="h-9 pl-7 text-xs bg-white dark:bg-[#0B1220] border-amber-300 dark:border-amber-800/60"
                          />
                        </div>
                        <Button
                          type="button"
                          disabled={placingBid}
                          onClick={() => handlePlaceBid(bidAmount ? Number(bidAmount) : minBid)}
                          className="h-9 px-4 bg-[#2A54BF] hover:bg-[#1E40AF] text-white text-xs font-bold cursor-pointer"
                        >
                          {placingBid ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Gavel className="h-3.5 w-3.5 mr-1.5" />}
                          {bidAmount ? 'Place Custom Bid' : `Quick Bid ${formatNaira(minBid)}`}
                        </Button>
                      </div>
                    )}

                    {auctionEnded && (
                      <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                        This auction has ended.{listing.details?.highestBidderName ? ` Winning bidder: ${listing.details.highestBidderName}.` : ''}
                      </div>
                    )}

                    {bids.length > 0 && (
                      <div className="pt-2 border-t border-amber-200/80 dark:border-amber-800/40 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900/80 dark:text-amber-300/80">
                          Recent Bids ({bidCount})
                        </div>
                        <div className="max-h-28 overflow-y-auto space-y-1">
                          {bids.slice(0, 8).map((b, idx) => (
                            <div key={b.id || idx} className="flex items-center justify-between text-xs bg-white/80 dark:bg-[#0B1220]/70 rounded-lg px-2.5 py-1.5">
                              <span className="font-medium text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
                                {idx === 0 ? '🏆 ' : ''}{b.bidderName}
                              </span>
                              <span className="font-mono font-bold text-[#2A54BF] dark:text-[#6E9BF8]">
                                {formatNaira(b.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </>
            ) : category === 'REAL_ESTATE' ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6">
                  <Spec icon={<Home className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Type" value={PROPERTY_TYPE_LABELS[listing.propertyType] || listing.propertyType} />
                  <Spec icon={<Car className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Bedrooms" value={String(listing.bedrooms || 'Studio')} />
                  <Spec icon={<Toilet className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Bathrooms" value={String(listing.bathrooms)} />
                  <Spec icon={<Car className="h-4 w-4 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Parking" value={String(listing.parkingSpaces)} />
                </div>

                {/* Amenities */}
                <section className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-3">Amenities & Facilities</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <Amenity ok={listing.hasBorehole} icon={<Droplet className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Borehole water" />
                    <Amenity ok={listing.hasPrepaidMeter} icon={<Zap className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Prepaid meter" />
                    <Amenity ok={listing.hasInsideToilet} icon={<Toilet className="h-3.5 w-3.5 text-[#2E4A68] dark:text-[#7F9CC4]" />} label="Inside toilet" />
                    <Amenity ok={listing.hasCCTV} icon={<ShieldCheck className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="CCTV / Security" />
                    <Amenity ok={listing.hasGenerator} icon={<Zap className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="Generator wiring" />
                    <Amenity ok={listing.hasWiFi} icon={<Wifi className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />} label="WiFi-ready" />
                    <Amenity ok={listing.furnished} icon={<Home className="h-3.5 w-3.5 text-[#2E4A68] dark:text-[#7F9CC4]" />} label="Furnished" />
                    {Array.isArray(listing.details?.customAmenities) &&
                      listing.details.customAmenities.map((custom: string) => (
                        <Amenity
                          key={custom}
                          ok={true}
                          icon={<Sparkles className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />}
                          label={custom}
                        />
                      ))}
                  </div>
                </section>

                <Separator className="my-6 bg-[#DCE7F7] dark:bg-[#223250]" />

                {/* Fee breakdown */}
                <section className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-3 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" /> Transparent Fee Breakdown
                  </h4>
                  <div className="rounded-xl border border-[#DCE7F7] dark:border-[#223250] overflow-hidden bg-[#F6F9FF] dark:bg-[#0B1220]">
                    <FeeRow label="Property price" value={formatNaira(listing.annualRent)} bold />
                    <FeeRow label="Service fee" value={formatNaira(listing.agentFee)} />
                    <FeeRow label="Legal fee" value={formatNaira(listing.legalFee)} />
                    {fees && (
                      <>
                        <FeeRow label="Stamp duty (FIRS 0.78%)" value={formatNaira(fees.stampDuty)} />
                        <FeeRow label="Member service fee" value={formatNaira(fees.memberServiceFee)} />
                        <FeeRow label="Agreement + e-sign fee" value={formatNaira(fees.agreementFee)} hint="First agreement free for eligible sellers" />
                        {fees.providerProcessingFee > 0 && (
                          <FeeRow label="Flutterwave processing fee" value={formatNaira(fees.providerProcessingFee)} hint="Charged by your payment provider (card / bank transfer)" />
                        )}
                        {fees.mapstarTransactionFee > 0 && (
                          <FeeRow label="Mapstar transaction fee" value={formatNaira(fees.mapstarTransactionFee)} />
                        )}
                      </>
                    )}
                    <div className="bg-[#EAF0FE] dark:bg-[#16233A] px-4 py-3 flex items-center justify-between border-t border-[#DCE7F7] dark:border-[#223250]">
                      <span className="text-sm font-semibold text-[#0F1B2D] dark:text-[#EAF2FF]">Total payable</span>
                      <span className="text-xl font-extrabold text-[#2A54BF] dark:text-[#6E9BF8]">
                        {formatNaira(fees?.totalMemberPays ?? listing.annualRent + listing.cautionFee + listing.legalFee + listing.agentFee)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-[#2E4A68] dark:text-[#7F9CC4] mt-2 flex items-start gap-1">
                    <AlertCircle className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8] mt-0.5 shrink-0" />
                    Escrow funds are held securely until digital agreement e-signing and handover.
                  </p>
                </section>
              </>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-6">
                <Spec icon={<Package className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />} label="Category" value={categoryMeta.label} />
                <Spec icon={<Tag className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />} label="Subcategory" value={String(listing.details?.subcategory || categoryMeta.shortLabel)} />
                <Spec icon={<Sparkles className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />} label="Condition" value={String(listing.details?.condition || 'Brand New')} />
                <Spec icon={<Building2 className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />} label="Brand" value={String(listing.details?.brand || 'Unbranded / Generic')} />
                <Spec icon={<Truck className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />} label="Delivery" value={String(listing.details?.deliveryOption || 'Local Pickup')} />
                <Spec
                  icon={<CheckCircle2 className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />}
                  label="Pricing & Qty"
                  value={`${listing.details?.quantity ? `${listing.details.quantity} available` : '1 available'}${listing.details?.negotiable ? ' · Negotiable' : ''}`}
                />
              </div>
            )}

            {/* Availability & Last Renewed */}
            <section className="mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-1 flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-[#2A54BF] dark:text-[#6E9BF8]" /> Available from
                </div>
                <div className="text-sm font-semibold text-[#0F1B2D] dark:text-[#EAF2FF]">
                  {new Date(listing.availableFrom).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#2E4A68] dark:text-[#7F9CC4] mb-1 flex items-center gap-1">
                  <Clock className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Last renewed on
                </div>
                <div className="text-sm font-semibold text-[#0F1B2D] dark:text-[#EAF2FF]">
                  {listing.lastRenewedAt
                    ? new Date(listing.lastRenewedAt).toLocaleString('en-NG', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Not yet renewed'}
                </div>
              </div>
            </section>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                type="button"
                onClick={() => onMessageSeller && onMessageSeller(listing)}
                className="flex-1 h-11 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2A54BF] dark:hover:bg-[#2E5CCB] text-white font-semibold text-sm shadow-md shadow-[#3B6FE0]/25 transition cursor-pointer flex items-center justify-center gap-2"
                disabled={listing.status === 'RECENTLY_LET'}
              >
                <MessageSquare className="h-4 w-4" />
                <span>{contactButtonLabel}</span>
              </Button>
              {onViewInMap ? (
                <button
                  type="button"
                  onClick={() => onViewInMap(listing)}
                  className="flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#EAF0FE] dark:bg-[#16233A] text-[#2A54BF] dark:text-[#7FA8FF] hover:bg-[#DCE7F7] dark:hover:bg-[#1E2F4D] transition cursor-pointer font-semibold text-xs shadow-xs"
                >
                  <MapPin className="h-4 w-4" />
                  <span>View in Map</span>
                </button>
              ) : (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${listing.latitude},${listing.longitude}&travelmode=driving`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition cursor-pointer font-semibold text-xs shadow-xs"
                >
                  <Navigation className="h-4 w-4" />
                  <span>Directions</span>
                </a>
              )}
              <Button
                variant="outline"
                type="button"
                onClick={() => onToggleSave && onToggleSave(listing.id)}
                className={`h-11 px-4 border text-xs font-bold rounded-xl transition-all cursor-pointer shadow-xs flex items-center gap-1.5 ${
                  isSaved
                    ? 'border-[#3B6FE0] bg-[#EAF0FE] text-[#2A54BF] dark:bg-[#101A2B] dark:border-[#2E5CCB] dark:text-[#6E9BF8] ring-1 ring-[#3B6FE0]/50'
                    : 'border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] hover:bg-[#EAF0FE] dark:hover:bg-[#16233A] hover:text-[#0F1B2D] dark:hover:text-white'
                }`}
                title={isSaved ? 'Remove from saved listings' : 'Save this listing'}
              >
                <Bookmark className={`h-4 w-4 transition-transform ${isSaved ? 'fill-[#3B6FE0] text-[#2A54BF] dark:fill-[#7FA8FF] dark:text-[#6E9BF8] scale-110' : ''}`} />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </Button>
            </div>
            <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-[#2E4A68] dark:text-[#7F9CC4]">
              <span>
                Seller: {listing.sellerName || 'Mapstar Seller'}
              </span>
              {listing.rating !== null && listing.rating !== undefined && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#2A54BF] dark:text-[#6E9BF8]">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  {Number(listing.rating).toFixed(1)} ({listing.reviewsCount})
                </span>
              )}
              {listing.sellerId && onViewSellerProfile && (
                <button
                  type="button"
                  onClick={() => onViewSellerProfile(listing)}
                  className="underline font-semibold text-[#2A54BF] dark:text-[#6E9BF8] hover:opacity-80 cursor-pointer"
                >
                  View Profile
                </button>
              )}
            </div>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>

    {/* Fullscreen Media Lightbox with Swipe & Contract Button */}
    {fullscreenMedia && mediaItems.length > 0 && (
      <div
        className="fixed inset-0 z-[10050] bg-black/95 flex items-center justify-center select-none pointer-events-auto"
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current
          const diff = endX - touchStartXRef.current
          if (Math.abs(diff) > 45 && mediaItems.length > 1) {
            if (diff < 0) {
              setActiveMediaIdx((prev) => (prev < mediaItems.length - 1 ? prev + 1 : 0))
            } else {
              setActiveMediaIdx((prev) => (prev > 0 ? prev - 1 : mediaItems.length - 1))
            }
          }
          touchStartXRef.current = null
        }}
      >
        <button
          type="button"
          onClick={() => setFullscreenMedia(false)}
          className="absolute top-4 right-4 z-30 h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 backdrop-blur-md cursor-pointer"
          title="Contract media"
        >
          <Minimize2 className="h-4 w-4" />
          <span>Contract</span>
        </button>

        <div className="absolute top-4 left-4 z-30 px-3 py-1.5 rounded-full bg-white/10 text-white text-xs font-mono">
          {activeMediaIdx + 1} / {mediaItems.length}
        </div>

        {mediaItems.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveMediaIdx((prev) => (prev > 0 ? prev - 1 : mediaItems.length - 1))}
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
              title="Previous"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => setActiveMediaIdx((prev) => (prev < mediaItems.length - 1 ? prev + 1 : 0))}
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
              title="Next"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}

        <div className="w-full h-full flex items-center justify-center p-4 sm:p-12">
          {currentMedia?.type === 'video' ? (
            <video
              key={`fs-${currentMedia.url}`}
              src={currentMedia.url}
              controls
              autoPlay
              playsInline
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={currentMedia?.url}
              alt={`${listing.title} fullscreen`}
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          )}
        </div>
      </div>
    )}
    </>
  )
}

function Spec({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-3 flex items-center gap-2.5">
      <div className="p-2 rounded-lg bg-[#EAF0FE] dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] text-[#2A54BF] dark:text-[#6E9BF8] shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wide text-[#2E4A68] dark:text-[#7F9CC4] font-medium truncate">{label}</div>
        <div className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] truncate">{value}</div>
      </div>
    </div>
  )
}

function Amenity({ ok, icon, label }: { ok: boolean; icon: React.ReactNode; label: string }) {
  return (
    <div className={`rounded-lg border px-3 py-2 flex items-center gap-2 text-xs font-medium transition ${
      ok
        ? 'border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF]'
        : 'border-[#DCE7F7]/40 dark:border-[#223250]/40 bg-transparent text-[#2E4A68] dark:text-[#7F9CC4] opacity-50'
    }`}>
      {icon}
      <span className="truncate">{label}</span>
      {ok && <span className="ml-auto text-[10px] text-[#2A54BF] dark:text-[#6E9BF8] font-bold">âœ“</span>}
    </div>
  )
}

function FeeRow({ label, value, bold, hint }: { label: string; value: string; bold?: boolean; hint?: string }) {
  return (
    <div className="px-4 py-2.5 flex items-center justify-between text-xs border-b border-[#DCE7F7] dark:border-[#223250] last:border-b-0 hover:bg-[#F6F9FF]/60 dark:hover:bg-[#101A2B]/40 transition">
      <div>
        <div className={bold ? 'font-semibold text-[#0F1B2D] dark:text-[#EAF2FF]' : 'text-[#0F1B2D] dark:text-[#DCE7F7]'}>{label}</div>
        {hint && <div className="text-[10px] text-[#2A54BF]/90 dark:text-[#6E9BF8]/80">{hint}</div>}
      </div>
      <div className={bold ? 'font-bold text-[#0F1B2D] dark:text-[#EAF2FF] font-mono' : 'text-[#0F1B2D] dark:text-[#DCE7F7] font-mono'}>{value}</div>
    </div>
  )
}
