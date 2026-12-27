export type ListingCategoryType =
  | 'REAL_ESTATE'
  | 'CARS'
  | 'ELECTRONICS'
  | 'FASHION'
  | 'HOME_GOODS'
  | 'OTHER_ITEMS'

export type MarketplaceBrowseCategory = 'ALL' | ListingCategoryType

export interface CategoryMeta {
  id: ListingCategoryType
  label: string
  shortLabel: string
  singularLabel: string
  pluralLabel: string
  description: string
  priceLabel: string
  requiresAgentApproval: boolean
  subcategories: string[]
}

export const LISTING_CATEGORIES: ListingCategoryType[] = [
  'REAL_ESTATE',
  'CARS',
  'ELECTRONICS',
  'FASHION',
  'HOME_GOODS',
  'OTHER_ITEMS',
]

export const MARKETPLACE_CATEGORIES: Record<ListingCategoryType, CategoryMeta> = {
  REAL_ESTATE: {
    id: 'REAL_ESTATE',
    label: 'Property & Real Estate',
    shortLabel: 'Property',
    singularLabel: 'property',
    pluralLabel: 'properties',
    description: 'Homes, land, apartments & commercial spaces',
    priceLabel: 'asking price',
    requiresAgentApproval: true,
    subcategories: [
      'Self-Contained',
      'Room & Parlour',
      'Mini Flat',
      '1-Bedroom Flat',
      '2-Bedroom Flat',
      '3-Bedroom Flat',
      'Duplex',
    ],
  },
  CARS: {
    id: 'CARS',
    label: 'Vehicles',
    shortLabel: 'Vehicles',
    singularLabel: 'vehicle',
    pluralLabel: 'vehicles',
    description: 'Cars, SUVs, motorcycles & trucks',
    priceLabel: 'asking price',
    requiresAgentApproval: false,
    subcategories: ['Sedan', 'SUV', 'Truck', 'Bus / Van', 'Motorcycle', 'Auto Parts'],
  },
  ELECTRONICS: {
    id: 'ELECTRONICS',
    label: 'Electronics',
    shortLabel: 'Electronics',
    singularLabel: 'electronic item',
    pluralLabel: 'electronics',
    description: 'Phones, laptops, TVs, gaming & gadgets',
    priceLabel: 'price',
    requiresAgentApproval: false,
    subcategories: [
      'Phones & Tablets',
      'Laptops & Computers',
      'TV & Audio',
      'Gaming & Consoles',
      'Cameras & Drones',
      'Accessories & Chargers',
    ],
  },
  FASHION: {
    id: 'FASHION',
    label: 'Fashion & Style',
    shortLabel: 'Fashion',
    singularLabel: 'fashion item',
    pluralLabel: 'fashion items',
    description: 'Clothing, sneakers, bags, watches & jewelry',
    priceLabel: 'price',
    requiresAgentApproval: false,
    subcategories: [
      'Clothing',
      'Shoes & Sneakers',
      'Bags & Luggage',
      'Watches & Jewelry',
      'Eyewear & Accessories',
    ],
  },
  HOME_GOODS: {
    id: 'HOME_GOODS',
    label: 'Home & Furniture',
    shortLabel: 'Home & Goods',
    singularLabel: 'home item',
    pluralLabel: 'home & furniture items',
    description: 'Furniture, appliances, kitchenware & tools',
    priceLabel: 'price',
    requiresAgentApproval: false,
    subcategories: [
      'Furniture',
      'Kitchen & Appliances',
      'Home Decor',
      'Solar & Power',
      'Garden & Tools',
    ],
  },
  OTHER_ITEMS: {
    id: 'OTHER_ITEMS',
    label: 'Other Items',
    shortLabel: 'Other',
    singularLabel: 'item',
    pluralLabel: 'other items',
    description: 'Books, sports, collectibles, music & more',
    priceLabel: 'price',
    requiresAgentApproval: false,
    subcategories: [
      'Books & Media',
      'Sports & Fitness',
      'Collectibles & Art',
      'Musical Instruments',
      'Baby & Kids',
      'Health & Beauty',
      'General / Other',
    ],
  },
}

export const ITEM_CONDITIONS = [
  'Brand New',
  'Open Box',
  'Used - Like New',
  'Used - Good',
  'Used - Fair',
  'Refurbished',
] as const

export const DELIVERY_OPTIONS = [
  'Local Pickup',
  'Delivery Available',
  'Nationwide Shipping',
] as const

export function normalizeCategory(value?: string | null): ListingCategoryType {
  if (!value) return 'REAL_ESTATE'
  const upper = value.toUpperCase()
  if ((LISTING_CATEGORIES as string[]).includes(upper)) {
    return upper as ListingCategoryType
  }
  return 'REAL_ESTATE'
}

export function isValidCategory(value?: string | null): value is ListingCategoryType {
  if (!value) return false
  return (LISTING_CATEGORIES as string[]).includes(value.toUpperCase())
}

export function isPropertyCategory(category?: string | null): boolean {
  return normalizeCategory(category) === 'REAL_ESTATE'
}

export function isVehicleCategory(category?: string | null): boolean {
  return normalizeCategory(category) === 'CARS'
}

export function isMarketplaceItemCategory(category?: string | null): boolean {
  const normalized = normalizeCategory(category)
  return normalized !== 'REAL_ESTATE' && normalized !== 'CARS'
}

export function getCategoryMeta(category?: string | null): CategoryMeta {
  return MARKETPLACE_CATEGORIES[normalizeCategory(category)]
}
