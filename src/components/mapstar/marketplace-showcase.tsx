'use client'

import { useRef } from 'react'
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
} from 'lucide-react'
import type { MarketplaceBrowseCategory } from '@/lib/categories'

interface MarketplaceShowcaseProps {
  activeCategory: MarketplaceBrowseCategory
  searchQuery: string
  onSelectDepartment: (category: MarketplaceBrowseCategory, query?: string) => void
  onOpenSell: () => void
}

const DISCOVERY_ITEMS: Array<{
  id: string
  label: string
  category: MarketplaceBrowseCategory
  query: string
  icon: typeof Smartphone
}> = [
  { id: 'phones', label: 'Phones', category: 'ELECTRONICS', query: 'phone', icon: Smartphone },
  { id: 'laptops', label: 'Laptops', category: 'ELECTRONICS', query: 'laptop', icon: Laptop },
  { id: 'auctions', label: 'Car Auctions', category: 'CARS', query: '', icon: Gavel },
  { id: 'cars', label: 'Vehicles', category: 'CARS', query: '', icon: Car },
  { id: 'houses', label: 'Houses', category: 'REAL_ESTATE', query: '', icon: HomeIcon },
  { id: 'fashion', label: 'Fashion', category: 'FASHION', query: '', icon: Shirt },
  { id: 'watches', label: 'Watches', category: 'FASHION', query: 'watch', icon: Watch },
  { id: 'furniture', label: 'Furniture', category: 'HOME_GOODS', query: '', icon: Sofa },
  { id: 'solar', label: 'Solar', category: 'HOME_GOODS', query: 'solar', icon: Sun },
  { id: 'gaming', label: 'Gaming', category: 'ELECTRONICS', query: 'gaming', icon: Gamepad2 },
  { id: 'audio', label: 'Audio', category: 'ELECTRONICS', query: 'audio', icon: Headphones },
  { id: 'more', label: 'More Items', category: 'OTHER_ITEMS', query: '', icon: Package },
]

export default function MarketplaceShowcase({
  activeCategory,
  searchQuery,
  onSelectDepartment,
}: MarketplaceShowcaseProps) {
  const railRef = useRef<HTMLDivElement | null>(null)

  const scrollRail = (direction: 'left' | 'right') => {
    railRef.current?.scrollBy({ left: direction === 'left' ? -220 : 220, behavior: 'smooth' })
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => scrollRail('left')}
        aria-label="Scroll left"
        className="hidden sm:flex shrink-0 h-8 w-8 rounded-full border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#0B1220] text-[#2E4A68] dark:text-[#7F9CC4] hover:text-[#2A54BF] items-center justify-center transition cursor-pointer"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>

      <div
        ref={railRef}
        data-no-swipe="true"
        className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-0.5"
      >
        {DISCOVERY_ITEMS.map((item) => {
          const Icon = item.icon
          const isSelected =
            activeCategory === item.category &&
            (item.query ? searchQuery.toLowerCase() === item.query.toLowerCase() : searchQuery === '')
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectDepartment(item.category, item.query)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer ${
                isSelected
                  ? 'border-[#2A54BF] bg-[#2A54BF] text-white dark:border-[#2E5CCB] dark:bg-[#2E5CCB]'
                  : 'border-[#DCE7F7] bg-white text-[#2E4A68] hover:border-[#2A54BF]/50 hover:text-[#2A54BF] dark:border-[#223250] dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:hover:text-[#6E9BF8]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => scrollRail('right')}
        aria-label="Scroll right"
        className="hidden sm:flex shrink-0 h-8 w-8 rounded-full border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#0B1220] text-[#2E4A68] dark:text-[#7F9CC4] hover:text-[#2A54BF] items-center justify-center transition cursor-pointer"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
