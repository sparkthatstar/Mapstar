'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Laptop,
  Car,
  Gavel,
  Home as HomeIcon,
  Shirt,
  Watch,
  Sofa,
  Gamepad2,
  Sun,
  Headphones,
  Package,
  ArrowRight,
  Sparkles,
} from 'lucide-react'
import type { MarketplaceBrowseCategory } from '@/lib/categories'

interface MarketplaceShowcaseProps {
  activeCategory: MarketplaceBrowseCategory
  searchQuery: string
  onSelectDepartment: (category: MarketplaceBrowseCategory, query?: string) => void
  onOpenSell: () => void
}

const HERO_SLIDES = [
  {
    id: 'holiday-deals',
    eyebrow: 'HOLIDAY MARKETPLACE',
    title: 'Shop Verified Electronics, Fashion & Home Essentials',
    subtitle: 'Discover phones, laptops, sneakers, appliances & more from trusted sellers across Nigeria.',
    cta: 'Explore Marketplace',
    category: 'ELECTRONICS' as MarketplaceBrowseCategory,
    query: '',
    gradient: 'from-[#0F1B2D] via-[#1B3566] to-[#2A54BF]',
    accent: 'text-[#FBBF24]',
  },
  {
    id: 'vehicle-auctions',
    eyebrow: 'LIVE VEHICLE AUCTIONS',
    title: 'Bid on Clean, Used & Salvage Vehicles Direct from Owners',
    subtitle: 'Place real-time bids with transparent bid history, reserve tracking, and instant updates.',
    cta: 'Browse Vehicles',
    category: 'CARS' as MarketplaceBrowseCategory,
    query: '',
    gradient: 'from-[#1E293B] via-[#312E81] to-[#1D4ED8]',
    accent: 'text-[#FDE68A]',
  },
  {
    id: 'verified-homes',
    eyebrow: 'PROPERTIES & LODGES',
    title: 'Verified Apartments & Student Lodges with Transparent Fees',
    subtitle: 'Inspect properties with 360° tours, video walkthroughs, and regulated fee schedules.',
    cta: 'Find Properties',
    category: 'REAL_ESTATE' as MarketplaceBrowseCategory,
    query: '',
    gradient: 'from-[#064E3B] via-[#0F766E] to-[#1D4ED8]',
    accent: 'text-[#A7F3D0]',
  },
  {
    id: 'sell-anything',
    eyebrow: 'SELL ON MAPSTAR',
    title: 'Turn Your Items, Cars or Stock Into Cash Today',
    subtitle: 'List electronics, fashion, furniture, or launch a vehicle auction in under 60 seconds.',
    cta: 'Start Selling',
    category: 'ALL' as MarketplaceBrowseCategory,
    action: 'sell' as const,
    gradient: 'from-[#450A0A] via-[#7F1D1D] to-[#991B1B]',
    accent: 'text-[#FDE047]',
  },
]

const DISCOVERY_TILES: Array<{
  id: string
  label: string
  sublabel: string
  category: MarketplaceBrowseCategory
  query: string
  icon: typeof Smartphone
  tone: string
}> = [
  {
    id: 'phones',
    label: 'Phones & Tablets',
    sublabel: 'iPhone, Samsung & more',
    category: 'ELECTRONICS',
    query: 'phone',
    icon: Smartphone,
    tone: 'bg-blue-50 text-[#2A54BF] dark:bg-blue-950/60 dark:text-[#6E9BF8]',
  },
  {
    id: 'laptops',
    label: 'Laptops & PCs',
    sublabel: 'MacBook, HP, Dell',
    category: 'ELECTRONICS',
    query: 'laptop',
    icon: Laptop,
    tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  {
    id: 'auctions',
    label: 'Vehicle Auctions',
    sublabel: 'Good & salvage cars',
    category: 'CARS',
    query: '',
    icon: Gavel,
    tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  {
    id: 'cars',
    label: 'Cars & SUVs',
    sublabel: 'Toyota, Lexus, Benz',
    category: 'CARS',
    query: '',
    icon: Car,
    tone: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  {
    id: 'apartments',
    label: 'Apartments & Flats',
    sublabel: 'Self-con, 1-3 Bed',
    category: 'REAL_ESTATE',
    query: '',
    icon: HomeIcon,
    tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  {
    id: 'fashion',
    label: 'Fashion & Sneakers',
    sublabel: 'Clothing, bags & shoes',
    category: 'FASHION',
    query: '',
    icon: Shirt,
    tone: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  {
    id: 'watches',
    label: 'Watches & Jewelry',
    sublabel: 'Luxury & smartwatches',
    category: 'FASHION',
    query: 'watch',
    icon: Watch,
    tone: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
  },
  {
    id: 'furniture',
    label: 'Home & Furniture',
    sublabel: 'Sofas, kitchen & decor',
    category: 'HOME_GOODS',
    query: '',
    icon: Sofa,
    tone: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
  },
  {
    id: 'solar',
    label: 'Solar & Power',
    sublabel: 'Inverters & panels',
    category: 'HOME_GOODS',
    query: 'solar',
    icon: Sun,
    tone: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/60 dark:text-yellow-300',
  },
  {
    id: 'gaming',
    label: 'Gaming & Consoles',
    sublabel: 'PS5, Xbox & controllers',
    category: 'ELECTRONICS',
    query: 'gaming',
    icon: Gamepad2,
    tone: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  {
    id: 'audio',
    label: 'TV & Audio',
    sublabel: 'Speakers & headphones',
    category: 'ELECTRONICS',
    query: 'audio',
    icon: Headphones,
    tone: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300',
  },
  {
    id: 'other',
    label: 'More Finds',
    sublabel: 'Books, sports & tools',
    category: 'OTHER_ITEMS',
    query: '',
    icon: Package,
    tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
]

export default function MarketplaceShowcase({
  activeCategory,
  searchQuery,
  onSelectDepartment,
  onOpenSell,
}: MarketplaceShowcaseProps) {
  const [slideIndex, setSlideIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const railRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (paused) return
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length)
    }, 5500)
    return () => clearInterval(timer)
  }, [paused])

  const currentSlide = HERO_SLIDES[slideIndex]

  const scrollRail = (direction: 'left' | 'right') => {
    if (!railRef.current) return
    const delta = direction === 'left' ? -280 : 280
    railRef.current.scrollBy({ left: delta, behavior: 'smooth' })
  }

  return (
    <div className="space-y-4">
      {/* Mature Ubuy-style Hero Promo Slider */}
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-r ${currentSlide.gradient} text-white shadow-md border border-white/10 transition-all duration-500`}
      >
        <div className="px-5 py-5 sm:px-8 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="max-w-xl space-y-1.5">
            <div className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest ${currentSlide.accent}`}>
              <Sparkles className="h-3 w-3" />
              <span>{currentSlide.eyebrow}</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug text-white">
              {currentSlide.title}
            </h2>
            <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
              {currentSlide.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                if ('action' in currentSlide && currentSlide.action === 'sell') {
                  onOpenSell()
                } else {
                  onSelectDepartment(currentSlide.category, currentSlide.query)
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0F1B2D] hover:bg-[#F6F9FF] text-xs font-extrabold shadow-md transition cursor-pointer"
            >
              <span>{currentSlide.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Prev / Next Controls + Dots */}
        <button
          type="button"
          onClick={() => setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
          aria-label="Previous slide"
          className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-black/25 hover:bg-black/45 text-white items-center justify-center backdrop-blur-xs transition cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
          aria-label="Next slide"
          className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-black/25 hover:bg-black/45 text-white items-center justify-center backdrop-blur-xs transition cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <div className="flex items-center justify-center gap-1.5 pb-2.5">
          {HERO_SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Go to slide ${idx + 1}`}
              onClick={() => setSlideIndex(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === slideIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Sliding Item & Department Discovery Carousel */}
      <div className="bg-white dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] rounded-2xl p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] tracking-tight">
              Shop by Category &amp; Popular Searches
            </h3>
            <p className="text-[11px] text-[#2E4A68] dark:text-[#7F9CC4]">
              Slide to explore phones, laptops, vehicle auctions, fashion, homes &amp; more
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollRail('left')}
              aria-label="Scroll categories left"
              className="h-7 w-7 rounded-lg border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] text-[#2E4A68] dark:text-[#7F9CC4] hover:text-[#2A54BF] flex items-center justify-center transition cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollRail('right')}
              aria-label="Scroll categories right"
              className="h-7 w-7 rounded-lg border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] text-[#2E4A68] dark:text-[#7F9CC4] hover:text-[#2A54BF] flex items-center justify-center transition cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          ref={railRef}
          data-no-swipe="true"
          className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar scroll-smooth pb-1"
        >
          {DISCOVERY_TILES.map((tile) => {
            const Icon = tile.icon
            const isSelected =
              activeCategory === tile.category &&
              (tile.query ? searchQuery.toLowerCase() === tile.query.toLowerCase() : searchQuery === '')
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => onSelectDepartment(tile.category, tile.query)}
                className={`shrink-0 w-36 sm:w-40 flex flex-col justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#2A54BF] bg-[#EAF0FE]/70 ring-1 ring-[#2A54BF] dark:border-[#6E9BF8] dark:bg-[#16233A]'
                    : 'border-[#DCE7F7] bg-[#F6F9FF]/60 hover:bg-[#EAF0FE]/50 hover:border-[#2A54BF]/50 dark:border-[#223250] dark:bg-[#101A2B]/60 dark:hover:bg-[#16233A]'
                }`}
              >
                <div className={`h-8 w-8 rounded-lg flex items-center justify-center mb-2 ${tile.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
                    {tile.label}
                  </div>
                  <div className="text-[10px] text-[#2E4A68] dark:text-[#7F9CC4] truncate mt-0.5">
                    {tile.sublabel}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
