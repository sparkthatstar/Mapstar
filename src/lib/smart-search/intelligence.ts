import { NIGERIA_STATES } from '@/lib/nigeria-states'
import type { ListingCategoryType } from '@/lib/categories'
import type { SearchAmbiguity, SearchSortOption, SmartSearchInterpretation } from './schema'

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

const PIDGIN_AND_SLANG_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\babeg\b/gi, 'please'],
  [/\bwey no cost pass\b/gi, 'under'],
  [/\bwey no pass\b/gi, 'under'],
  [/\bno pass\b/gi, 'under'],
  [/\bnot more than\b/gi, 'under'],
  [/\bbelow\b/gi, 'under'],
  [/\bless than\b/gi, 'under'],
  [/\babove\b/gi, 'over'],
  [/\bmore than\b/gi, 'over'],
  [/\btear rubber\b/gi, 'brand new'],
  [/\btokunbo\b/gi, 'foreign used'],
  [/\bbelgium\b/gi, 'foreign used'],
  [/\b9ja used\b/gi, 'nigerian used'],
  [/\bnaija used\b/gi, 'nigerian used'],
  [/\bself[\s-]?con\b/gi, 'self-contained'],
  [/\bselfcon\b/gi, 'self-contained'],
  [/\b(\d+)\s*br\b/gi, '$1 bedroom'],
  [/\b(\d+)\s*bed\b/gi, '$1 bedroom'],
  [/\bdey\b/gi, 'is'],
  [/\bwan\b/gi, 'want'],
  [/\bwetin\b/gi, 'what'],
  [/\bfor\s+(\d+(?:\.\d+)?\s*(?:m|million|k|thousand))\b/gi, 'under $1'],
]

export const KNOWN_CITIES_AND_AREAS: Array<{
  name: string
  state: string
  city: string
  area?: string
  aliases?: string[]
}> = [
  { name: 'Enugu', state: 'Enugu', city: 'Enugu', aliases: ['enugu', 'enugwu', '042'] },
  { name: 'Independence Layout', state: 'Enugu', city: 'Enugu', area: 'Independence Layout', aliases: ['independence layout', 'ind layout'] },
  { name: 'New Haven', state: 'Enugu', city: 'Enugu', area: 'New Haven', aliases: ['new haven'] },
  { name: 'Ogui', state: 'Enugu', city: 'Enugu', area: 'Ogui', aliases: ['ogui'] },
  { name: 'Abakpa', state: 'Enugu', city: 'Enugu', area: 'Abakpa', aliases: ['abakpa'] },
  { name: 'Owerri', state: 'Imo', city: 'Owerri', aliases: ['owerri', 'owere', 'owr'] },
  { name: 'Ikenegbu', state: 'Imo', city: 'Owerri', area: 'Ikenegbu', aliases: ['ikenegbu'] },
  { name: 'Aladinma', state: 'Imo', city: 'Owerri', area: 'Aladinma', aliases: ['aladinma'] },
  { name: 'Eziobodo', state: 'Imo', city: 'Owerri', area: 'Eziobodo', aliases: ['eziobodo', 'futo'] },
  { name: 'Ihiagwa', state: 'Imo', city: 'Owerri', area: 'Ihiagwa', aliases: ['ihiagwa'] },
  { name: 'Umuguma', state: 'Imo', city: 'Owerri', area: 'Umuguma', aliases: ['umuguma'] },
  { name: 'Lagos', state: 'Lagos', city: 'Lagos', aliases: ['lagos', 'lasgidi', 'eko'] },
  { name: 'Lekki', state: 'Lagos', city: 'Lagos', area: 'Lekki', aliases: ['lekki', 'lekki phase 1', 'lekki phase 2'] },
  { name: 'Ikeja', state: 'Lagos', city: 'Lagos', area: 'Ikeja', aliases: ['ikeja'] },
  { name: 'Victoria Island', state: 'Lagos', city: 'Lagos', area: 'Victoria Island', aliases: ['victoria island', 'vi'] },
  { name: 'Yaba', state: 'Lagos', city: 'Lagos', area: 'Yaba', aliases: ['yaba'] },
  { name: 'Surulere', state: 'Lagos', city: 'Lagos', area: 'Surulere', aliases: ['surulere'] },
  { name: 'Ikoyi', state: 'Lagos', city: 'Lagos', area: 'Ikoyi', aliases: ['ikoyi'] },
  { name: 'Ajah', state: 'Lagos', city: 'Lagos', area: 'Ajah', aliases: ['ajah'] },
  { name: 'Abuja', state: 'FCT Abuja', city: 'Abuja', aliases: ['abuja', 'fct', 'fct abuja'] },
  { name: 'Wuse', state: 'FCT Abuja', city: 'Abuja', area: 'Wuse', aliases: ['wuse', 'wuse 2'] },
  { name: 'Gwarinpa', state: 'FCT Abuja', city: 'Abuja', area: 'Gwarinpa', aliases: ['gwarinpa'] },
  { name: 'Maitama', state: 'FCT Abuja', city: 'Abuja', area: 'Maitama', aliases: ['maitama'] },
  { name: 'Garki', state: 'FCT Abuja', city: 'Abuja', area: 'Garki', aliases: ['garki'] },
  { name: 'Port Harcourt', state: 'Rivers', city: 'Port Harcourt', aliases: ['port harcourt', 'ph', 'phc', 'portharcourt'] },
  { name: 'Ibadan', state: 'Oyo', city: 'Ibadan', aliases: ['ibadan'] },
  { name: 'Kano', state: 'Kano', city: 'Kano', aliases: ['kano'] },
  { name: 'Benin City', state: 'Edo', city: 'Benin City', aliases: ['benin', 'benin city'] },
  { name: 'Uyo', state: 'Akwa Ibom', city: 'Uyo', aliases: ['uyo'] },
  { name: 'Awka', state: 'Anambra', city: 'Awka', aliases: ['awka'] },
  { name: 'Asaba', state: 'Delta', city: 'Asaba', aliases: ['asaba'] },
  { name: 'Calabar', state: 'Cross River', city: 'Calabar', aliases: ['calabar'] },
]

const CAR_BRANDS = [
  'Toyota', 'Honda', 'Lexus', 'Mercedes', 'Mercedes-Benz', 'Ford', 'Hyundai',
  'Kia', 'Nissan', 'Volkswagen', 'BMW', 'Audi', 'Land Rover', 'Range Rover',
  'Peugeot', 'Mitsubishi', 'Mazda', 'Suzuki', 'Innoson', 'Acura', 'Infiniti',
]

const PHONE_AND_TECH_BRANDS = [
  'Apple', 'iPhone', 'Samsung', 'Tecno', 'Infinix', 'Xiaomi', 'Redmi',
  'Google', 'Pixel', 'Oppo', 'Vivo', 'Nokia', 'HP', 'Dell', 'Lenovo', 'Asus', 'MacBook', 'Sony', 'LG',
]

const COLORS = [
  'black', 'white', 'silver', 'grey', 'gray', 'red', 'blue', 'green',
  'gold', 'brown', 'beige', 'navy', 'maroon', 'yellow', 'orange',
]

export function normalizeLanguage(raw: string): string {
  let text = raw.trim()
  for (const [pattern, replacement] of PIDGIN_AND_SLANG_REPLACEMENTS) {
    text = text.replace(pattern, replacement)
  }
  return text.replace(/\s+/g, ' ').trim()
}

function parsePriceToken(numStr: string, unit?: string): number | null {
  const n = Number(numStr.replace(/,/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  const u = (unit || '').toLowerCase()
  if (u.startsWith('m')) return Math.round(n * 1_000_000)
  if (u.startsWith('k') || u.startsWith('thousand')) return Math.round(n * 1_000)
  if (n < 1000) return null
  return Math.round(n)
}

export function extractPriceRange(normalized: string): {
  minPrice: number | null
  maxPrice: number | null
} {
  let minPrice: number | null = null
  let maxPrice: number | null = null

  const betweenMatch = normalized.match(
    /\bbetween\s+(?:₦|ngn|n)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|k|thousand)?\s+(?:and|to|-)\s+(?:₦|ngn|n)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|k|thousand)?/i
  )
  if (betweenMatch) {
    const p1 = parsePriceToken(betweenMatch[1], betweenMatch[2] || betweenMatch[4])
    const p2 = parsePriceToken(betweenMatch[3], betweenMatch[4] || betweenMatch[2])
    if (p1 !== null && p2 !== null) {
      minPrice = Math.min(p1, p2)
      maxPrice = Math.max(p1, p2)
      return { minPrice, maxPrice }
    }
  }

  const maxMatch = normalized.match(
    /\b(?:under|max|maximum|budget|up to)\s+(?:₦|ngn|n)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|k|thousand)?\b/i
  )
  if (maxMatch) {
    maxPrice = parsePriceToken(maxMatch[1], maxMatch[2])
  }

  const minMatch = normalized.match(
    /\b(?:over|min|minimum|from|at least)\s+(?:₦|ngn|n)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|k|thousand)?\b/i
  )
  if (minMatch) {
    minPrice = parsePriceToken(minMatch[1], minMatch[2])
  }

  if (minPrice === null && maxPrice === null) {
    const standalone = normalized.match(
      /(?:₦|ngn)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|k|thousand)\b/i
    )
    if (standalone) {
      maxPrice = parsePriceToken(standalone[1], standalone[2])
    }
  }

  return { minPrice, maxPrice }
}

export function extractLocation(normalized: string): {
  country: 'Nigeria'
  state: string | null
  city: string | null
  area: string | null
} {
  const lower = normalized.toLowerCase()
  for (const loc of KNOWN_CITIES_AND_AREAS) {
    const aliases = loc.aliases || [loc.name.toLowerCase()]
    for (const alias of aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return {
          country: 'Nigeria',
          state: loc.state,
          city: loc.city,
          area: loc.area || null,
        }
      }
    }
  }
  for (const st of NIGERIA_STATES) {
    if (new RegExp(`\\b${st.name.toLowerCase()}\\b`, 'i').test(lower)) {
      return {
        country: 'Nigeria',
        state: st.name,
        city: st.name === 'FCT Abuja' ? 'Abuja' : st.name,
        area: null,
      }
    }
  }
  return { country: 'Nigeria', state: null, city: null, area: null }
}

export function extractCategoryRuleBased(normalized: string): {
  category: ListingCategoryType | null
  subcategory: string | null
} {
  const lower = normalized.toLowerCase()

  if (/\b(house|apartment|flat|lodge|self-contained|duplex|bungalow|land|plot|room|bedroom|hostel|rent|mansion)\b/.test(lower)) {
    let subcategory: string | null = null
    if (/\bself-contained\b/.test(lower)) subcategory = 'Self-Contained'
    else if (/\bduplex\b/.test(lower)) subcategory = 'Duplex'
    else if (/\bmini\s*flat\b/.test(lower)) subcategory = 'Mini Flat'
    else if (/\bland|plot\b/.test(lower)) subcategory = 'Land'
    else if (/\b3\s*bedroom\b/.test(lower)) subcategory = '3-Bedroom Flat'
    else if (/\b2\s*bedroom\b/.test(lower)) subcategory = '2-Bedroom Flat'
    else if (/\b1\s*bedroom\b/.test(lower)) subcategory = '1-Bedroom Flat'
    return { category: 'REAL_ESTATE', subcategory }
  }

  if (
    /\b(car|cars|vehicle|vehicles|suv|sedan|truck|bus|motorcycle|bike|camry|corolla|accord|civic|highlander|rav4|rx350|gle|glk|sienna)\b/.test(lower) ||
    CAR_BRANDS.some((b) => new RegExp(`\\b${b.toLowerCase()}\\b`).test(lower))
  ) {
    let subcategory: string | null = null
    if (/\bsuv\b/.test(lower)) subcategory = 'SUV'
    else if (/\bsedan\b/.test(lower)) subcategory = 'Sedan'
    else if (/\btruck\b/.test(lower)) subcategory = 'Truck'
    else if (/\bmotorcycle|bike\b/.test(lower)) subcategory = 'Motorcycle'
    else if (/\bbus|van\b/.test(lower)) subcategory = 'Bus / Van'
    return { category: 'CARS', subcategory }
  }

  if (
    /\b(phone|smartphone|iphone|samsung|tecno|infinix|redmi|xiaomi|laptop|macbook|computer|tv|television|ps5|playstation|xbox|camera|drone|gadget|tablet|ipad|airpods)\b/.test(lower)
  ) {
    let subcategory: string | null = null
    if (/\b(phone|smartphone|iphone|samsung|tecno|infinix|redmi|xiaomi|tablet|ipad)\b/.test(lower)) {
      subcategory = 'Phones & Tablets'
    } else if (/\b(laptop|macbook|computer)\b/.test(lower)) {
      subcategory = 'Laptops & Computers'
    } else if (/\b(ps5|playstation|xbox|gaming)\b/.test(lower)) {
      subcategory = 'Gaming & Consoles'
    } else if (/\b(tv|television|speaker|audio)\b/.test(lower)) {
      subcategory = 'TV & Audio'
    }
    return { category: 'ELECTRONICS', subcategory }
  }

  if (/\b(shirt|dress|shoe|sneaker|bag|watch|jewelry|clothes|fashion|wig|perfume)\b/.test(lower)) {
    return { category: 'FASHION', subcategory: null }
  }

  if (/\b(sofa|chair|table|bed|mattress|fridge|refrigerator|ac|air conditioner|generator|furniture|microwave|cooker)\b/.test(lower)) {
    return { category: 'HOME_GOODS', subcategory: null }
  }

  return { category: null, subcategory: null }
}

export function extractSpecificationsAndRelationships(
  rawQuery: string,
  normalized: string
): {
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
  ambiguities: SearchAmbiguity[]
} {
  const lower = normalized.toLowerCase()
  const ambiguities: SearchAmbiguity[] = []

  // Bedrooms
  let bedrooms: number | null = null
  const bedMatch = lower.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:-|\s)?(?:bedroom|bedrooms)\b/)
  if (bedMatch) {
    bedrooms = WORD_NUMBERS[bedMatch[1]] ?? Number(bedMatch[1])
  } else {
    // Ambiguous "five-room house" / "5 room house"
    const roomMatch = lower.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:-|\s)?rooms?\b/)
    if (roomMatch) {
      const count = WORD_NUMBERS[roomMatch[1]] ?? Number(roomMatch[1])
      if (Number.isFinite(count) && count > 0) {
        ambiguities.push({
          field: 'bedrooms',
          message: `Did you mean ${count} bedrooms or ${count} total rooms?`,
          options: [
            { label: `${count} Bedrooms`, patch: { bedrooms: count, ambiguities: [] } },
            { label: `${count} Total Rooms (Any bedrooms)`, patch: { bedrooms: null, keywords: [`${count} rooms`], ambiguities: [] } },
          ],
        })
      }
    }
  }

  // Bathrooms
  let bathrooms: number | null = null
  const bathMatch = lower.match(/\b(\d+|one|two|three|four|five)\s*(?:-|\s)?(?:bathroom|bathrooms|bath)\b/)
  if (bathMatch) {
    bathrooms = WORD_NUMBERS[bathMatch[1]] ?? Number(bathMatch[1])
  }

  // Year (1985 - 2027)
  let year: number | null = null
  const yearMatch = lower.match(/\b(19[89]\d|20[0-2]\d)\b/)
  if (yearMatch) {
    year = Number(yearMatch[1])
  }

  // Brand & Model
  let brand: string | null = null
  for (const b of [...CAR_BRANDS, ...PHONE_AND_TECH_BRANDS]) {
    if (new RegExp(`\\b${b.toLowerCase()}\\b`).test(lower)) {
      brand = b
      break
    }
  }

  let model: string | null = null
  const modelMatch = lower.match(/\b(camry|corolla|accord|civic|highlander|rav4|rx\s?350|sienna|elantra|sonata|iphone\s?\d{1,2}(?:\s?pro(?:\s?max)?)?|galaxy\s?s\d{1,2}|macbook\s?(?:pro|air)?|ps5)\b/i)
  if (modelMatch) {
    model = modelMatch[1].trim()
  }

  // Color
  let color: string | null = null
  for (const c of COLORS) {
    if (new RegExp(`\\b${c}\\b`).test(lower)) {
      color = c
      break
    }
  }

  // Condition
  let condition: string | null = null
  if (/\bbrand new\b|\bnew\b/.test(lower)) condition = 'Brand New'
  else if (/\bforeign used\b/.test(lower)) condition = 'Foreign Used'
  else if (/\bnigerian used\b/.test(lower)) condition = 'Nigerian Used'
  else if (/\bfairly used\b|\bused\b/.test(lower)) condition = 'Fairly Used'

  // Furnished
  let furnished: boolean | null = null
  if (/\bunfurnished\b/.test(lower)) furnished = false
  else if (/\bfurnished\b/.test(lower)) furnished = true

  // Negative condition: "without an agent" / "no agent" / "direct landlord"
  let withoutAgent: boolean | null = null
  if (/\b(?:without(?:\s+an?)?\s+agent|no\s+agent|direct\s+(?:landlord|owner))\b/.test(lower)) {
    withoutAgent = true
  }

  // Sort relationships
  let sort: SearchSortOption = 'newest'
  if (/\b(cheapest|lowest price|most affordable)\b/.test(lower)) sort = 'price_asc'
  else if (/\b(most expensive|highest price|luxury)\b/.test(lower)) sort = 'price_desc'
  else if (/\b(newest|latest|recent)\b/.test(lower)) sort = 'newest'

  return {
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
    ambiguities,
  }
}
