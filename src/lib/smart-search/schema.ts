import type { ListingCategoryType } from '@/lib/categories'

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW'
export type SearchSortOption = 'newest' | 'price_asc' | 'price_desc' | 'relevance'

export interface SearchAmbiguity {
  field: string
  message: string
  options: Array<{ label: string; patch: Partial<SmartSearchInterpretation> }>
}

export interface SmartSearchInterpretation {
  rawQuery: string
  normalizedQuery: string
  category: ListingCategoryType | null
  subcategory: string | null
  location: {
    country: 'Nigeria'
    state: string | null
    city: string | null
    area: string | null
  }
  minPrice: number | null
  maxPrice: number | null
  currency: 'NGN'
  bedrooms: number | null
  bathrooms: number | null
  brand: string | null
  model: string | null
  color: string | null
  year: number | null
  condition: string | null
  furnished: boolean | null
  withoutAgent: boolean | null
  sort: SearchSortOption
  keywords: string[]
  confidence: number
  confidenceLevel: ConfidenceLevel
  ambiguities: SearchAmbiguity[]
}

export const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set([
  'REAL_ESTATE',
  'CARS',
  'ELECTRONICS',
  'FASHION',
  'HOME_GOODS',
  'OTHER_ITEMS',
])

export const ALLOWED_SORTS: ReadonlySet<string> = new Set([
  'newest',
  'price_asc',
  'price_desc',
  'relevance',
])

/**
 * Strictly validates and sanitizes a SmartSearchInterpretation before it
 * reaches the database query layer. Rejects unknown/malicious fields.
 */
export function validateSearchInterpretation(
  input: unknown
): { ok: true; data: SmartSearchInterpretation } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid search interpretation payload.' }
  }
  const obj = input as Record<string, any>

  const rawQuery = typeof obj.rawQuery === 'string' ? obj.rawQuery.trim().slice(0, 300) : ''
  const normalizedQuery =
    typeof obj.normalizedQuery === 'string' ? obj.normalizedQuery.trim().slice(0, 300) : rawQuery

  const category =
    typeof obj.category === 'string' && ALLOWED_CATEGORIES.has(obj.category)
      ? (obj.category as ListingCategoryType)
      : null

  const subcategory =
    typeof obj.subcategory === 'string' && obj.subcategory.trim()
      ? obj.subcategory.trim().slice(0, 80)
      : null

  const loc = obj.location && typeof obj.location === 'object' ? obj.location : {}
  const state = typeof loc.state === 'string' && loc.state.trim() ? loc.state.trim().slice(0, 60) : null
  const city = typeof loc.city === 'string' && loc.city.trim() ? loc.city.trim().slice(0, 60) : null
  const area = typeof loc.area === 'string' && loc.area.trim() ? loc.area.trim().slice(0, 80) : null

  const minPrice =
    typeof obj.minPrice === 'number' && Number.isFinite(obj.minPrice) && obj.minPrice >= 0
      ? Math.round(obj.minPrice)
      : null
  const maxPrice =
    typeof obj.maxPrice === 'number' && Number.isFinite(obj.maxPrice) && obj.maxPrice >= 0
      ? Math.round(obj.maxPrice)
      : null

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return { ok: false, error: 'Minimum price cannot exceed maximum price.' }
  }

  const bedrooms =
    typeof obj.bedrooms === 'number' && Number.isInteger(obj.bedrooms) && obj.bedrooms >= 0 && obj.bedrooms <= 20
      ? obj.bedrooms
      : null
  const bathrooms =
    typeof obj.bathrooms === 'number' && Number.isInteger(obj.bathrooms) && obj.bathrooms >= 0 && obj.bathrooms <= 20
      ? obj.bathrooms
      : null
  const year =
    typeof obj.year === 'number' && Number.isInteger(obj.year) && obj.year >= 1970 && obj.year <= 2030
      ? obj.year
      : null

  const brand = typeof obj.brand === 'string' && obj.brand.trim() ? obj.brand.trim().slice(0, 50) : null
  const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim().slice(0, 50) : null
  const color = typeof obj.color === 'string' && obj.color.trim() ? obj.color.trim().slice(0, 30) : null
  const condition =
    typeof obj.condition === 'string' && obj.condition.trim() ? obj.condition.trim().slice(0, 40) : null

  const furnished = typeof obj.furnished === 'boolean' ? obj.furnished : null
  const withoutAgent = typeof obj.withoutAgent === 'boolean' ? obj.withoutAgent : null
  const sort =
    typeof obj.sort === 'string' && ALLOWED_SORTS.has(obj.sort)
      ? (obj.sort as SearchSortOption)
      : 'newest'

  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords
        .filter((k: unknown): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k: string) => k.trim().slice(0, 40))
        .slice(0, 12)
    : []

  const confidence =
    typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
      ? Math.max(0, Math.min(1, obj.confidence))
      : 0.5

  const ambiguities: SearchAmbiguity[] = Array.isArray(obj.ambiguities) ? obj.ambiguities.slice(0, 3) : []
  const confidenceLevel: ConfidenceLevel =
    ambiguities.length > 0 || confidence < 0.5
      ? 'LOW'
      : confidence >= 0.8
      ? 'HIGH'
      : 'MEDIUM'

  return {
    ok: true,
    data: {
      rawQuery,
      normalizedQuery,
      category,
      subcategory,
      location: { country: 'Nigeria', state, city, area },
      minPrice,
      maxPrice,
      currency: 'NGN',
      bedrooms,
      bathrooms,
      brand,
      model,
      color,
      year,
      condition,
      furnished,
      withoutAgent,
      sort,
      keywords,
      confidence,
      confidenceLevel,
      ambiguities,
    },
  }
}
