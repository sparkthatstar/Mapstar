'use client'

import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Home,
  Briefcase,
  Building,
  Car,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  MapPin,
  Check,
  UploadCloud,
  Image as ImageIcon,
  Video,
  Trash2,
  ShieldCheck,
  Sparkles,
  X,
  Smartphone,
  Shirt,
  Sofa,
  Package,
} from 'lucide-react'
import type { MockListing } from '@/lib/mock-data'
import type { AuthedUser } from '@/lib/user-auth'
import { NIGERIA_STATES } from '@/lib/nigeria-states'
import {
  LISTING_CATEGORIES,
  MARKETPLACE_CATEGORIES,
  ITEM_CONDITIONS,
  DELIVERY_OPTIONS,
  getCategoryMeta,
  type ListingCategoryType,
} from '@/lib/categories'

interface ListPropertyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: AuthedUser | null
  /** Categories this user may list (per-category approvals). Null/undefined = unrestricted client-side (admin or legacy session); the server always enforces. */
  approvedCategories?: string[] | null
  onListingCreated: (listing: MockListing, updatedUser?: AuthedUser) => void
}

const PROPERTY_TYPES = [
  { value: 'SELF_CONTAINED', label: 'Self-Contained' },
  { value: 'ROOM_PARLOUR', label: 'Room & Parlour' },
  { value: 'MINI_FLAT', label: 'Mini Flat' },
  { value: 'ONE_BEDROOM_FLAT', label: '1-Bedroom Flat' },
  { value: 'TWO_BEDROOM_FLAT', label: '2-Bedroom Flat' },
  { value: 'THREE_BEDROOM_FLAT', label: '3-Bedroom Flat' },
  { value: 'DUPLEX', label: 'Duplex' },
]

export default function ListPropertyDialog({
  open,
  onOpenChange,
  user,
  approvedCategories,
  onListingCreated,
}: ListPropertyDialogProps) {
  const restrictedCategories: string[] | null = Array.isArray(approvedCategories)
    ? approvedCategories
    : null
  const canPostProperty = Boolean(
    user &&
      (!restrictedCategories || restrictedCategories.includes('REAL_ESTATE'))
  )
  const canPostCar = Boolean(
    user && (!restrictedCategories || restrictedCategories.includes('CARS'))
  )

  // Category selection defaults to the first approved category when the
  // user's listing privileges are category-restricted.
  const initialCategory: ListingCategoryType = restrictedCategories
    ? ((restrictedCategories.find((c) =>
        (LISTING_CATEGORIES as string[]).includes(c)
      ) as ListingCategoryType) || 'CARS')
    : canPostProperty
    ? 'REAL_ESTATE'
    : 'CARS'
  const [category, setCategory] = useState<ListingCategoryType>(initialCategory)

  // Marketplace item fields (ELECTRONICS, FASHION, HOME_GOODS, OTHER_ITEMS)
  const [itemSubcategory, setItemSubcategory] = useState('')
  const [customSubcategory, setCustomSubcategory] = useState('')
  const [itemBrand, setItemBrand] = useState('')
  const [itemCondition, setItemCondition] = useState<string>(ITEM_CONDITIONS[0])
  const [itemPrice, setItemPrice] = useState('')
  const [itemDelivery, setItemDelivery] = useState<string>(DELIVERY_OPTIONS[0])
  const [itemNegotiable, setItemNegotiable] = useState(true)
  const [itemQuantity, setItemQuantity] = useState('1')

  // Vehicle fields (for CARS)
  const [carMake, setCarMake] = useState('')
  const [carModel, setCarModel] = useState('')
  const [carYear, setCarYear] = useState('2018')
  const [carMileage, setCarMileage] = useState('')
  const [carTransmission, setCarTransmission] = useState('Automatic')
  const [carFuelType, setCarFuelType] = useState('Petrol')
  const [carCondition, setCarCondition] = useState('Foreign Used')
  const [carPrice, setCarPrice] = useState('')
  const [carSaleType, setCarSaleType] = useState<'DIRECT_SALE' | 'AUCTION'>('DIRECT_SALE')
  const [carBidIncrement, setCarBidIncrement] = useState('50000')
  const [carReservePrice, setCarReservePrice] = useState('')
  const [carAuctionDays, setCarAuctionDays] = useState('7')

  // Listing fields (All-Nigeria coverage)
  const [title, setTitle] = useState('')
  const [stateName, setStateName] = useState('Lagos')
  const [city, setCity] = useState('')
  const [area, setArea] = useState('')
  const [address, setAddress] = useState('')
  const [propertyType, setPropertyType] = useState('SELF_CONTAINED')
  const [annualRent, setAnnualRent] = useState('')
  const [agentFee, setAgentFee] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<'AVAILABLE' | 'COMING_SOON' | 'UNDER_INSPECTION'>('AVAILABLE')

  // Amenities (none preselected — posters tick only what the property has)
  const [hasBorehole, setHasBorehole] = useState(false)
  const [hasPrepaidMeter, setHasPrepaidMeter] = useState(false)
  const [hasInsideToilet, setHasInsideToilet] = useState(false)
  const [hasGenerator, setHasGenerator] = useState(false)
  const [hasCCTV, setHasCCTV] = useState(false)
  const [hasWiFi, setHasWiFi] = useState(false)
  const [furnished, setFurnished] = useState(false)
  const [customAmenities, setCustomAmenities] = useState<string[]>([])
  const [customAmenityInput, setCustomAmenityInput] = useState('')

  // Media (Photos & Video)
  const [photos, setPhotos] = useState<string[]>([])
  const [videoUrl, setVideoUrl] = useState<string>('')
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [videoUploadStatus, setVideoUploadStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle')
  const [videoUploadMsg, setVideoUploadMsg] = useState('')

  // Status
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files
    if (!files || files.length === 0) return

    setUploadingPhotos(true)
    setError(null)
    try {
      const newUrls: string[] = []
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const fd = new FormData()
        fd.append('file', file)
        fd.append('type', 'image')

        const res = await fetch('/api/storage/upload', {
          method: 'POST',
          body: fd,
        })
        const data = await res.json()
        if (res.ok && data.url) {
          newUrls.push(data.url)
        } else {
          throw new Error(data.error || 'Failed to upload photo')
        }
      }
      setPhotos((prev) => [...prev, ...newUrls])
    } catch (err: any) {
      setError('Photo upload failed: ' + err.message)
    } finally {
      setUploadingPhotos(false)
      e.target.value = ''
    }
  }

  async function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    // Limit check (e.g. 100MB)
    if (file.size > 100 * 1024 * 1024) {
      setVideoUploadStatus('error')
      setVideoUploadMsg('Video exceeds maximum size limit of 100MB.')
      e.target.value = ''
      return
    }

    setUploadingVideo(true)
    setVideoUploadStatus('uploading')
    setVideoUploadMsg(`Uploading ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`)
    setError(null)

    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('type', 'video')

      const res = await fetch('/api/storage/upload', {
        method: 'POST',
        body: fd,
      })
      const data = await res.json()
      if (res.ok && data.url) {
        setVideoUrl(data.url)
        setVideoUploadStatus('success')
        setVideoUploadMsg('Video uploaded successfully!')
      } else {
        throw new Error(data.error || 'Failed to upload video')
      }
    } catch (err: any) {
      setVideoUploadStatus('error')
      setVideoUploadMsg(err.message || 'Video upload failed. Please try a different video format or smaller file.')
    } finally {
      setUploadingVideo(false)
      e.target.value = ''
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (photos.length === 0 && !videoUrl) {
      setError('Please upload at least one photo or one video.')
      return
    }

    if (category === 'CARS') {
      const priceNum = parseInt(carPrice, 10)
      const isAuction = carSaleType === 'AUCTION'
      if (!carMake.trim() || !carModel.trim() || !carYear.trim() || isNaN(priceNum) || priceNum <= 0) {
        setError(
          isAuction
            ? 'Please enter vehicle make, model, year, and a valid starting bid in Naira.'
            : 'Please enter vehicle make, model, year, and a valid price in Naira.'
        )
        return
      }

      const auctionDaysNum = Math.max(1, parseInt(carAuctionDays, 10) || 7)
      const auctionEndsAt = isAuction
        ? new Date(Date.now() + auctionDaysNum * 24 * 60 * 60 * 1000).toISOString()
        : undefined

      setLoading(true)
      try {
        const res = await fetch('/api/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: 'CARS',
            title: title.trim() || `${carYear} ${carMake.trim()} ${carModel.trim()}`,
            make: carMake.trim(),
            model: carModel.trim(),
            year: parseInt(carYear, 10) || 2018,
            mileage: carMileage ? parseInt(carMileage, 10) : null,
            transmission: carTransmission,
            fuelType: carFuelType,
            condition: carCondition,
            saleType: carSaleType,
            price: priceNum,
            ...(isAuction
              ? {
                  startingBid: priceNum,
                  bidIncrement: parseInt(carBidIncrement, 10) || 50000,
                  reservePrice: carReservePrice ? parseInt(carReservePrice, 10) : null,
                  auctionEndsAt,
                }
              : {}),
            city: city.trim() || stateName,
            state: stateName,
            area: area.trim() || city.trim() || stateName,
            description: description || `${carCondition} ${carYear} ${carMake} ${carModel} available in ${area || city || stateName}.`,
            photos,
            videoUrl,
          }),
        })

        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to publish vehicle listing')

        onListingCreated(data.listing, data.user)
        window.dispatchEvent(new CustomEvent('mapstar:listings-changed'))
        setSuccess(true)
        setTimeout(() => {
          setSuccess(false)
          onOpenChange(false)
          setTitle('')
          setCarMake('')
          setCarModel('')
          setCarMileage('')
          setCarPrice('')
          setCarReservePrice('')
          setCarSaleType('DIRECT_SALE')
          setDescription('')
          setPhotos([])
          setVideoUrl('')
        }, 1600)
      } catch (err: any) {
        setError(err.message || 'Something went wrong while publishing the vehicle.')
      } finally {
        setLoading(false)
      }
      return
    }

    if (category !== 'REAL_ESTATE') {
      const priceNum = parseInt(itemPrice, 10)
      if (!title.trim() || isNaN(priceNum) || priceNum <= 0) {
        setError('Please enter an item title and a valid price in Naira.')
        return
      }

      const categoryMeta = getCategoryMeta(category)
      setLoading(true)
      try {
        const res = await fetch('/api/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category,
            title: title.trim(),
            subcategory:
              (itemSubcategory || categoryMeta.subcategories[0]) === 'General / Other'
                ? customSubcategory.trim() || 'General / Other'
                : itemSubcategory || categoryMeta.subcategories[0],
            brand: itemBrand.trim(),
            condition: itemCondition,
            deliveryOption: itemDelivery,
            negotiable: itemNegotiable,
            quantity: parseInt(itemQuantity, 10) || 1,
            price: priceNum,
            city: city.trim() || stateName,
            state: stateName,
            area: area.trim() || city.trim() || stateName,
            description: description.trim() || `${itemCondition} ${title.trim()} available in ${area || city || stateName}.`,
            photos,
            videoUrl,
          }),
        })

        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `Failed to publish ${categoryMeta.singularLabel}`)

        onListingCreated(data.listing, data.user)
        window.dispatchEvent(new CustomEvent('mapstar:listings-changed'))
        setSuccess(true)
        setTimeout(() => {
          setSuccess(false)
          onOpenChange(false)
          setTitle('')
          setItemSubcategory('')
          setCustomSubcategory('')
          setItemBrand('')
          setItemPrice('')
          setItemQuantity('1')
          setDescription('')
          setPhotos([])
          setVideoUrl('')
        }, 1600)
      } catch (err: any) {
        setError(err.message || 'Something went wrong while publishing the item.')
      } finally {
        setLoading(false)
      }
      return
    }

    const rentNum = parseInt(annualRent, 10)
    if (isNaN(rentNum) || rentNum <= 0) {
      setError('Please specify a valid asking price in Naira.')
      return
    }

    setLoading(true)

    try {
      const res = await fetch('/api/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'REAL_ESTATE',
          title,
          city: city.trim() || stateName,
          state: stateName,
          area: area.trim() || city.trim() || stateName,
          address: address || `${area || city || stateName}, ${stateName}`,
          propertyType,
          annualRent: rentNum,
          agentFee: parseInt(agentFee, 10) || 0,
          description: description || `Modern ${propertyType.toLowerCase()} located in ${area}, ${city}.`,
          status,
          hasBorehole,
          hasPrepaidMeter,
          hasInsideToilet,
          hasGenerator,
          hasCCTV,
          hasWiFi,
          furnished,
          customAmenities,
          photos,
          videoUrl,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to publish listing')

      onListingCreated(data.listing, data.user)
      window.dispatchEvent(new CustomEvent('mapstar:listings-changed'))
      setSuccess(true)

      setTimeout(() => {
        setSuccess(false)
        onOpenChange(false)
        // Reset form
        setTitle('')
        setAnnualRent('')
        setAgentFee('')
        setCustomAmenities([])
        setCustomAmenityInput('')
        setHasBorehole(false)
        setHasPrepaidMeter(false)
        setHasInsideToilet(false)
        setHasGenerator(false)
        setHasCCTV(false)
        setHasWiFi(false)
        setFurnished(false)
        setVideoUploadStatus('idle')
        setVideoUploadMsg('')
        setDescription('')
        setAddress('')
        setPhotos([])
        setVideoUrl('')
      }, 1800)
    } catch (err: any) {
      setError(err.message || 'Something went wrong while publishing the listing.')
    } finally {
      setLoading(false)
    }
  }

  const canPost = Boolean(user && (canPostProperty || canPostCar))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-0 bg-white dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] shadow-2xl z-[9999] transition-colors">
        {/* Banner Header */}
        <div className="bg-gradient-to-r from-[#071636] via-[#0D2352] to-[#16346E] px-6 py-5 text-white sticky top-0 z-10 border-b border-[#D4AF37]/40">
          <div className="flex items-center gap-2 mb-1">
            <div className="h-7 w-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center">
              <Building className="h-4 w-4 text-[#F5D76E]" />
            </div>
            <span className="font-bold tracking-tight text-lg text-white">List on Mapstar</span>
          </div>
          <DialogTitle className="sr-only">List on Mapstar</DialogTitle>
          <DialogDescription className="text-[#DCE7F7]/85 text-xs">
            Sell items, vehicles, or list properties across all 36 Nigerian states &amp; FCT.
          </DialogDescription>
        </div>

        <div className="p-6">
          {!canPost ? (
            <div className="py-6 text-center space-y-4">
              <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Building className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Listing Approval Required
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                  To protect members from fake listings and unauthorized middleman fees, properties on Mapstar can only be published by approved sellers or Administrators.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 text-left text-xs text-amber-800 dark:text-amber-300">
                <strong>How to get approved:</strong> Apply for seller verification in your profile under <strong>&apos;Me&apos;</strong>. Mapstar administrators verify identity and approve your listing privileges promptly.
              </div>
              <Button
                onClick={() => onOpenChange(false)}
                className="w-full h-10 bg-[#0F1E3D] hover:bg-[#162B56] dark:bg-[#2E5CCB] dark:hover:bg-[#3B6FE0] border border-[#D4AF37]/60 text-white text-xs font-bold"
              >
                Go to Profile &apos;Me&apos; to Apply
              </Button>
            </div>
          ) : success ? (
            <div className="py-8 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-full bg-[#EAF0FE] dark:bg-[#16233A] border border-[#D4AF37]/60 dark:border-[#D4AF37]/40 flex items-center justify-center">
                <CheckCircle2 className="h-7 w-7 text-[#3B6FE0] dark:text-[#F5D76E]" />
              </div>
              <h3 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">Listing Published Successfully!</h3>
              <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] max-w-sm mx-auto">
                Your listing is now live on Mapstar for buyers and members to explore.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
                  <div className="flex-1 leading-snug">{error}</div>
                </div>
              )}

              {/* MEDIA: PHOTOS & VIDEO — enlarged dynamic upload space at the top of the form.
                  The same space is the upload control when empty and shows the uploaded
                  photos/video once present (with add-more controls always available). */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                    1. Photos and Video
                  </Label>
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    * Photo or Video Required
                  </span>
                </div>

                <div className="rounded-2xl border-2 border-dashed border-[#C9A227]/70 dark:border-[#C9A227]/50 bg-[#FBF3D5]/40 dark:bg-[#241A08]/40 p-4 space-y-3 min-h-[190px] flex flex-col">
                  {photos.length === 0 && !videoUrl && !uploadingPhotos && !uploadingVideo ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                      <UploadCloud className="h-10 w-10 text-[#A9821A] dark:text-[#E4C35A] mb-2" />
                      <p className="text-xs font-semibold text-[#3B2314] dark:text-[#FAF6F0]">Upload photos or a video</p>
                      <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mt-1 max-w-xs leading-relaxed">
                        At least one photo or one video is required to publish. Use the buttons below — your uploads will appear right here.
                      </p>
                    </div>
                  ) : (
                    <>
                      {photos.length > 0 && (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {photos.map((url, idx) => (
                            <div key={idx} className="relative group rounded-lg overflow-hidden border border-slate-200 aspect-video bg-slate-100">
                              <img src={url} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1 right-1 p-1 rounded-full bg-red-600/90 text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
                                title="Remove photo"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {uploadingVideo && (
                        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80 animate-pulse">
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold">{videoUploadMsg || 'Uploading video...'}</p>
                            <p className="text-[10px] text-amber-700/80 dark:text-amber-400/80">Please keep this dialog open while the video uploads.</p>
                          </div>
                        </div>
                      )}

                      {videoUploadStatus === 'error' && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800/80">
                          <span className="font-medium">{videoUploadMsg}</span>
                          <button
                            type="button"
                            onClick={() => setVideoUploadStatus('idle')}
                            className="text-red-600 dark:text-red-400 hover:underline text-[11px] font-bold ml-2 cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}

                      {videoUrl && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Video uploaded successfully
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setVideoUrl('')
                                setVideoUploadStatus('idle')
                                setVideoUploadMsg('')
                              }}
                              className="inline-flex items-center gap-1 text-red-500 hover:text-red-700 text-xs font-semibold cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Remove</span>
                            </button>
                          </div>
                          <div className="relative rounded-lg overflow-hidden border border-[#E5DAC8] dark:border-[#382618] bg-black aspect-video max-h-52 flex items-center justify-center">
                            <video
                              src={videoUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-contain"
                            >
                              Your browser does not support the video tag.
                            </video>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#0F1E3D] text-white hover:bg-[#162B56] dark:bg-[#2E5CCB] dark:hover:bg-[#3B6FE0] cursor-pointer shadow-xs">
                      {uploadingPhotos ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                      <span>{uploadingPhotos ? 'Uploading...' : 'Upload Photos'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                        disabled={uploadingPhotos || uploadingVideo}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#101A2B] text-[#0F1B2D] dark:text-[#EAF2FF] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shadow-xs transition">
                      {uploadingVideo ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B6FE0] dark:text-[#F5D76E]" /> : <UploadCloud className="h-3.5 w-3.5 text-slate-500" />}
                      <span>{uploadingVideo ? 'Uploading...' : videoUrl ? 'Change Video' : 'Upload Video'}</span>
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={handleVideoUpload}
                        disabled={uploadingPhotos || uploadingVideo}
                      />
                    </label>
                    <span className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] ml-auto">
                      {photos.length} photo{photos.length === 1 ? '' : 's'}{videoUrl ? ' · 1 video' : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* CATEGORY SELECTION */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                  2. What would you like to list?
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {LISTING_CATEGORIES.map((catId) => {
                    const meta = MARKETPLACE_CATEGORIES[catId]
                    const isSelected = category === catId
                    const isLocked = Boolean(
                      restrictedCategories && !restrictedCategories.includes(catId)
                    )
                    const Icon =
                      catId === 'REAL_ESTATE'
                        ? Home
                        : catId === 'CARS'
                          ? Car
                          : catId === 'ELECTRONICS'
                            ? Smartphone
                            : catId === 'FASHION'
                              ? Shirt
                              : catId === 'HOME_GOODS'
                                ? Sofa
                                : Package
                    return (
                      <button
                        key={catId}
                        type="button"
                        disabled={isLocked}
                        title={isLocked ? 'Requires admin approval for this category' : undefined}
                        onClick={() => {
                          if (isLocked) {
                            setError('This category needs admin approval. Apply under "Me" first.')
                            return
                          }
                          setCategory(catId)
                          setItemSubcategory(meta.subcategories[0] || '')
                          setCustomSubcategory('')
                          setError(null)
                        }}
                        className={`flex flex-col p-2.5 rounded-xl border text-left transition ${
                          isSelected
                            ? 'border-[#C9A227] bg-[#FBF3D5] ring-1 ring-[#C9A227] text-[#7A5C00] dark:bg-[#2A2110] dark:border-[#C9A227] dark:ring-[#C9A227] dark:text-[#E4C35A] cursor-pointer'
                            : 'border-[#E5DAC8] bg-[#FAF7F2] hover:bg-[#F3ECE2] text-[#3B2314] dark:border-[#382618] dark:bg-[#120C08] dark:hover:bg-[#24160E] dark:text-stone-300 cursor-pointer'
                        } ${isLocked ? 'opacity-45 cursor-not-allowed' : ''}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5 font-semibold text-xs text-[#0F1B2D] dark:text-[#EAF2FF]">
                            <Icon className={`h-3.5 w-3.5 ${isSelected ? 'text-[#B08A1E] dark:text-[#E4C35A]' : 'text-[#3B6FE0] dark:text-[#F5D76E]'}`} />
                            <span>{meta.shortLabel}</span>
                          </div>
                          {isSelected && <Check className="h-3.5 w-3.5 text-[#B08A1E] dark:text-[#E4C35A]" />}
                        </div>
                        <span className="text-[10px] text-[#5F7291] dark:text-[#93A7C4] leading-tight line-clamp-2">
                          {isLocked
                            ? 'Requires Approval'
                            : catId === 'REAL_ESTATE'
                            ? canPostProperty
                              ? 'Approved Seller · Houses'
                              : 'Requires Seller Approval'
                            : meta.description}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {category === 'REAL_ESTATE' && !canPostProperty ? (
                <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 space-y-2 text-xs">
                  <p className="font-bold text-[#78350F] dark:text-amber-300">
                    Property Seller Approval Required
                  </p>
                  <p className="text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                    Only administrator-approved sellers can publish real estate listings. Apply under <strong>&quot;Me&quot;</strong> → <strong>Apply to List</strong>, or switch to <strong>Vehicle</strong> above to list a car right away.
                  </p>
                </div>
              ) : category === 'CARS' ? (
                <div className="space-y-3 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                  <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                    3. Vehicle Specifications &amp; Sale Format
                  </Label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCarSaleType('DIRECT_SALE')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        carSaleType === 'DIRECT_SALE'
                          ? 'border-[#C9A227] bg-[#FBF3D5] ring-1 ring-[#C9A227] text-[#7A5C00] dark:bg-[#2A2110] dark:border-[#C9A227] dark:text-[#E4C35A]'
                          : 'border-[#E5DAC8] bg-[#FAF7F2] dark:border-[#382618] dark:bg-[#120C08] text-[#5F7291] dark:text-[#93A7C4]'
                      }`}
                    >
                      <div className="text-xs font-bold">Direct Sale</div>
                      <div className="text-[10px] opacity-80">Fixed asking price</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCarSaleType('AUCTION')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        carSaleType === 'AUCTION'
                          ? 'border-[#C9A227] bg-[#FBF3D5] ring-1 ring-[#C9A227] text-[#7A5C00] dark:bg-[#2A2110] dark:border-[#C9A227] dark:text-[#E4C35A]'
                          : 'border-[#E5DAC8] bg-[#FAF7F2] dark:border-[#382618] dark:bg-[#120C08] text-[#5F7291] dark:text-[#93A7C4]'
                      }`}
                    >
                      <div className="text-xs font-bold">Vehicle Auction</div>
                      <div className="text-[10px] opacity-80">Accept live bids (good or wrecked)</div>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Make</Label>
                      <Input
                        required
                        placeholder="e.g. Toyota"
                        value={carMake}
                        onChange={(e) => setCarMake(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Model</Label>
                      <Input
                        required
                        placeholder="e.g. Camry"
                        value={carModel}
                        onChange={(e) => setCarModel(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Year</Label>
                      <Input
                        required
                        type="number"
                        placeholder="e.g. 2018"
                        value={carYear}
                        onChange={(e) => setCarYear(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                        {carSaleType === 'AUCTION' ? 'Starting Bid (₦) *' : 'Price (₦) *'}
                      </Label>
                      <Input
                        required
                        type="number"
                        placeholder={carSaleType === 'AUCTION' ? 'e.g. 1500000' : 'e.g. 8500000'}
                        value={carPrice}
                        onChange={(e) => setCarPrice(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Mileage (km, optional)</Label>
                      <Input
                        type="number"
                        placeholder="e.g. 64000"
                        value={carMileage}
                        onChange={(e) => setCarMileage(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                  </div>

                  {carSaleType === 'AUCTION' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-[#FAF7F2] dark:bg-[#120C08] border border-[#E5DAC8] dark:border-[#382618]">
                      <div className="space-y-1">
                        <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Bid Increment (₦)</Label>
                        <Input
                          type="number"
                          min={1000}
                          placeholder="50000"
                          value={carBidIncrement}
                          onChange={(e) => setCarBidIncrement(e.target.value)}
                          className="h-9 text-xs bg-white dark:bg-[#1A120B] border-[#E5DAC8] dark:border-[#382618]"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Reserve Price (₦, optional)</Label>
                        <Input
                          type="number"
                          placeholder="Optional minimum"
                          value={carReservePrice}
                          onChange={(e) => setCarReservePrice(e.target.value)}
                          className="h-9 text-xs bg-white dark:bg-[#1A120B] border-[#E5DAC8] dark:border-[#382618]"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Auction Duration</Label>
                        <select
                          value={carAuctionDays}
                          onChange={(e) => setCarAuctionDays(e.target.value)}
                          className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-white dark:bg-[#1A120B] px-3 text-xs"
                        >
                          <option value="1">1 Day</option>
                          <option value="3">3 Days</option>
                          <option value="5">5 Days</option>
                          <option value="7">7 Days</option>
                          <option value="14">14 Days</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Transmission</Label>
                      <select
                        value={carTransmission}
                        onChange={(e) => setCarTransmission(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        <option value="Automatic">Automatic</option>
                        <option value="Manual">Manual</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Fuel Type</Label>
                      <select
                        value={carFuelType}
                        onChange={(e) => setCarFuelType(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        <option value="Petrol">Petrol</option>
                        <option value="Diesel">Diesel</option>
                        <option value="Hybrid">Hybrid</option>
                        <option value="Electric">Electric</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Condition</Label>
                      <select
                        value={carCondition}
                        onChange={(e) => setCarCondition(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        <option value="Foreign Used">Foreign Used</option>
                        <option value="Nigerian Used">Nigerian Used</option>
                        <option value="Brand New">Brand New</option>
                        <option value="Needs Repair">Needs Repair</option>
                        <option value="Wrecked / Salvage">Wrecked / Salvage</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">State</Label>
                      <select
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        {NIGERIA_STATES.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">City / Town *</Label>
                      <Input
                        required
                        placeholder="e.g. Lekki, Wuse, Owerri"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Neighborhood / Area</Label>
                      <Input
                        placeholder="e.g. Phase 1, Wuse II"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Listing Title (Optional)</Label>
                    <Input
                      placeholder="e.g. Clean 2018 Toyota Camry XLE"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                    />
                  </div>
                </div>
              ) : category !== 'REAL_ESTATE' ? (
                <div className="space-y-3 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                  <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                    3. {getCategoryMeta(category).label} Details
                  </Label>

                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Item Title *</Label>
                    <Input
                      required
                      placeholder="e.g. iPhone 15 Pro Max 256GB, Nike Air Force 1, 6-Seater Sofa..."
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Subcategory</Label>
                      <select
                        value={itemSubcategory || getCategoryMeta(category).subcategories[0]}
                        onChange={(e) => setItemSubcategory(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        {getCategoryMeta(category).subcategories.map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                      {(itemSubcategory || getCategoryMeta(category).subcategories[0]) === 'General / Other' && (
                        <Input
                          placeholder="Specify e.g. Generator, Tools, Furniture..."
                          value={customSubcategory}
                          onChange={(e) => setCustomSubcategory(e.target.value)}
                          className="mt-2 h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                        />
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Condition</Label>
                      <select
                        value={itemCondition}
                        onChange={(e) => setItemCondition(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        {ITEM_CONDITIONS.map((cond) => (
                          <option key={cond} value={cond}>
                            {cond}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Brand (Optional)</Label>
                      <Input
                        placeholder="e.g. Apple, Samsung, Zara"
                        value={itemBrand}
                        onChange={(e) => setItemBrand(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Price (₦) *</Label>
                      <Input
                        required
                        type="number"
                        placeholder="e.g. 250000"
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Quantity</Label>
                      <Input
                        type="number"
                        min={1}
                        value={itemQuantity}
                        onChange={(e) => setItemQuantity(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Delivery</Label>
                      <select
                        value={itemDelivery}
                        onChange={(e) => setItemDelivery(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        {DELIVERY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#0F1B2D] dark:text-[#EAF2FF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={itemNegotiable}
                      onChange={(e) => setItemNegotiable(e.target.checked)}
                      className="rounded border-[#E5DAC8]"
                    />
                    <span>Price is negotiable (open to offers)</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">State</Label>
                      <select
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full h-9 rounded-md border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-3 text-xs"
                      >
                        {NIGERIA_STATES.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">City / Town *</Label>
                      <Input
                        required
                        placeholder="e.g. Ikeja, Wuse, Owerri"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Area / Market</Label>
                      <Input
                        placeholder="e.g. Computer Village"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        className="h-9 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
              <>
              {/* BASIC DETAILS */}
              <div className="space-y-3 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                  3. Property Details
                </Label>

                <div className="space-y-1">
                  <Label htmlFor="prop-title" className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                    Property Title
                  </Label>
                  <Input
                    id="prop-title"
                    required
                    placeholder="e.g. Modern 2-bedroom apartment with constant water supply"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">State *</Label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] px-3 text-xs text-[#0F1B2D] dark:text-[#EAF2FF] focus:outline-none focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    >
                      {NIGERIA_STATES.map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">City / Town *</Label>
                    <Input
                      required
                      placeholder="e.g. Ikeja, Wuse, Owerri, Port Harcourt"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Neighborhood / Area *</Label>
                    <Input
                      required
                      placeholder="e.g. Victoria Island, Gwarinpa, Eziobodo"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="prop-addr" className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                    Specific Street / Landmark Address
                  </Label>
                  <Input
                    id="prop-addr"
                    placeholder="e.g. Plot 14, Eze Street, Opposite Salvation Ministry"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Property Type</Label>
                    <select
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value)}
                      className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] px-3 text-xs text-[#0F1B2D] dark:text-[#EAF2FF] focus:outline-none focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    >
                      {PROPERTY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">Initial Availability</Label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as any)}
                      className="w-full h-9 rounded-md border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] px-3 text-xs text-[#0F1B2D] dark:text-[#EAF2FF] focus:outline-none focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    >
                      <option value="AVAILABLE">Available for Inspection Now</option>
                      <option value="COMING_SOON">Coming Soon (Finishing up)</option>
                      <option value="UNDER_INSPECTION">Under Inspection</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* FINANCIALS */}
              <div className="space-y-3 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                  4. Pricing & Fees
                </Label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="prop-rent" className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                      Asking Price (₦)
                    </Label>
                    <Input
                      id="prop-rent"
                      type="number"
                      required
                      placeholder="e.g. 250000"
                      value={annualRent}
                      onChange={(e) => setAnnualRent(e.target.value)}
                      className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="prop-agent-fee" className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                      Service Fee (₦)
                    </Label>
                    <Input
                      id="prop-agent-fee"
                      type="number"
                      placeholder="e.g. 25000 (Optional)"
                      value={agentFee}
                      onChange={(e) => setAgentFee(e.target.value)}
                      className="h-9 text-xs bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
              </div>

              {/* AMENITIES */}
              <div className="space-y-2 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                <Label className="text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] block">
                  5. Key Amenities Included
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { label: 'Borehole Water', checked: hasBorehole, set: setHasBorehole },
                    { label: 'Prepaid Meter', checked: hasPrepaidMeter, set: setHasPrepaidMeter },
                    { label: 'Inside Toilet', checked: hasInsideToilet, set: setHasInsideToilet },
                    { label: 'Standby Generator', checked: hasGenerator, set: setHasGenerator },
                    { label: 'CCTV / Security', checked: hasCCTV, set: setHasCCTV },
                    { label: 'Furnished', checked: furnished, set: setFurnished },
                    { label: 'WiFi Access', checked: hasWiFi, set: setHasWiFi },
                  ].map((amenity, i) => (
                    <label
                      key={i}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer select-none transition ${
                        amenity.checked
                          ? 'border-[#3B6FE0] bg-[#EAF0FE] text-[#2A54BF] dark:bg-[#16233A] dark:border-[#D4AF37] dark:text-[#F5D76E] font-medium'
                          : 'border-[#DCE7F7] bg-[#F6F9FF] text-[#0F1B2D] hover:bg-[#EAF0FE] dark:border-[#223250] dark:bg-[#101A2B] dark:text-slate-200 dark:hover:bg-[#16233A]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={amenity.checked}
                        onChange={(e) => amenity.set(e.target.checked)}
                        className="rounded border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#101A2B] text-[#3B6FE0] focus:ring-[#3B6FE0] h-3.5 w-3.5"
                      />
                      <span>{amenity.label}</span>
                    </label>
                  ))}
                </div>

                {/* Custom Amenities Input & Chips */}
                <div className="pt-2 space-y-2">
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      placeholder="Add custom amenity (e.g. Solar Inverter, POP Ceiling, Wardrobe)"
                      value={customAmenityInput}
                      onChange={(e) => setCustomAmenityInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const trimmed = customAmenityInput.trim()
                          if (trimmed && !customAmenities.includes(trimmed)) {
                            setCustomAmenities((prev) => [...prev, trimmed])
                            setCustomAmenityInput('')
                          }
                        }
                      }}
                      className="h-8 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const trimmed = customAmenityInput.trim()
                        if (trimmed && !customAmenities.includes(trimmed)) {
                          setCustomAmenities((prev) => [...prev, trimmed])
                          setCustomAmenityInput('')
                        }
                      }}
                      className="h-8 px-3 text-xs font-semibold border-[#3B6FE0]/40 text-[#2A54BF] dark:text-[#7FA8FF] cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add
                    </Button>
                  </div>

                  {customAmenities.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {customAmenities.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#EAF0FE] dark:bg-[#16233A] border border-[#3B6FE0]/40 text-[#2A54BF] dark:text-[#F5D76E]"
                        >
                          <span>{item}</span>
                          <button
                            type="button"
                            onClick={() => setCustomAmenities((prev) => prev.filter((a) => a !== item))}
                            className="hover:text-rose-600 cursor-pointer"
                            title="Remove amenity"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              </>
              )}

              {/* DESCRIPTION */}
              <div className="space-y-1 pt-2 border-t border-[#E5DAC8] dark:border-[#382618]">
                <Label htmlFor="prop-desc" className="text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                  Brief Description
                </Label>
                <Textarea
                  id="prop-desc"
                  rows={2}
                  
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="text-xs resize-none bg-[#F6F9FF] dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#7F9CC4] focus:border-[#3B6FE0] dark:focus:border-[#D4AF37]"
                />
              </div>


              {/* SUBMIT BUTTON */}
              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-[#0F1E3D] hover:bg-[#162B56] dark:bg-[#2E5CCB] dark:hover:bg-[#3B6FE0] border border-[#D4AF37]/60 text-white font-semibold text-xs shadow-md shadow-[#0F1E3D]/25 mt-3 cursor-pointer transition"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Publishing Listing...
                  </>
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" /> Publish Listing to Mapstar
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
