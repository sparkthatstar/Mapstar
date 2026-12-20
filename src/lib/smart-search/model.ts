import modelWeights from '../../../data/smart-search/model-weights.json'
import type { ListingCategoryType } from '@/lib/categories'
import {
  extractCategoryRuleBased,
  extractLocation,
  extractPriceRange,
  extractSpecificationsAndRelationships,
  normalizeLanguage,
} from './intelligence'
import { validateSearchInterpretation, type SmartSearchInterpretation } from './schema'

interface NaiveBayesWeights {
  version: string
  totalDocs: number
  vocabSize: number
  classCounts: Record<string, number>
  classTokenTotals: Record<string, number>
  tokenCounts: Record<string, Record<string, number>>
}

const WEIGHTS = modelWeights as NaiveBayesWeights

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1)
}

export function predictCategoryWithMiniModel(query: string): {
  category: ListingCategoryType | null
  confidence: number
} {
  const tokens = tokenize(query)
  if (tokens.length === 0) return { category: null, confidence: 0 }

  const classes = Object.keys(WEIGHTS.classCounts)
  const scores: Record<string, number> = {}
  let maxLog = -Infinity

  for (const c of classes) {
    let logProb = Math.log(WEIGHTS.classCounts[c] / WEIGHTS.totalDocs)
    const denom = WEIGHTS.classTokenTotals[c] + WEIGHTS.vocabSize
    for (const tok of tokens) {
      const count = WEIGHTS.tokenCounts[c]?.[tok] || 0
      logProb += Math.log((count + 1) / denom)
    }
    scores[c] = logProb
    if (logProb > maxLog) maxLog = logProb
  }

  let sumExp = 0
  const probs: Record<string, number> = {}
  for (const c of classes) {
    const e = Math.exp(scores[c] - maxLog)
    probs[c] = e
    sumExp += e
  }

  let bestClass = classes[0]
  let bestProb = 0
  for (const c of classes) {
    probs[c] /= sumExp
    if (probs[c] > bestProb) {
      bestProb = probs[c]
      bestClass = c
    }
  }

  return {
    category: bestClass as ListingCategoryType,
    confidence: Number(bestProb.toFixed(4)),
  }
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'for', 'to', 'of', 'with', 'and', 'or',
  'please', 'abeg', 'find', 'me', 'show', 'need', 'want', 'looking', 'under',
  'over', 'below', 'above', 'between', 'around', 'is', 'are', 'that', 'this',
  'one', 'cheap', 'cheapest', 'newest', 'most', 'expensive', 'nigeria',
])

export function interpretSearchQuery(rawQuery: string): SmartSearchInterpretation {
  const cleanRaw = rawQuery.trim().slice(0, 300)
  const normalizedQuery = normalizeLanguage(cleanRaw)

  const ruleCat = extractCategoryRuleBased(normalizedQuery)
  const modelCat = predictCategoryWithMiniModel(normalizedQuery)

  const category = ruleCat.category ?? (modelCat.confidence >= 0.55 ? modelCat.category : null)
  const location = extractLocation(normalizedQuery)
  const { minPrice, maxPrice } = extractPriceRange(normalizedQuery)
  const specs = extractSpecificationsAndRelationships(cleanRaw, normalizedQuery)

  const keywords = tokenize(normalizedQuery)
    .filter((t) => !STOPWORDS.has(t))
    .slice(0, 8)

  // Compute overall interpretation confidence
  let confidence = 0.45
  if (ruleCat.category) confidence += 0.3
  else if (modelCat.category && modelCat.confidence >= 0.65) confidence += 0.2

  if (location.city || location.state) confidence += 0.1
  if (minPrice !== null || maxPrice !== null) confidence += 0.1
  if (specs.bedrooms !== null || specs.brand || specs.model || specs.year) confidence += 0.1
  if (specs.ambiguities.length > 0) confidence = Math.min(confidence, 0.45)

  confidence = Number(Math.min(0.98, confidence).toFixed(2))

  const candidate: SmartSearchInterpretation = {
    rawQuery: cleanRaw,
    normalizedQuery,
    category,
    subcategory: ruleCat.subcategory,
    location,
    minPrice,
    maxPrice,
    currency: 'NGN',
    bedrooms: specs.bedrooms,
    bathrooms: specs.bathrooms,
    brand: specs.brand,
    model: specs.model,
    color: specs.color,
    year: specs.year,
    condition: specs.condition,
    furnished: specs.furnished,
    withoutAgent: specs.withoutAgent,
    sort: specs.sort,
    keywords,
    confidence,
    confidenceLevel:
      specs.ambiguities.length > 0 || confidence < 0.5
        ? 'LOW'
        : confidence >= 0.8
        ? 'HIGH'
        : 'MEDIUM',
    ambiguities: specs.ambiguities,
  }

  const validated = validateSearchInterpretation(candidate)
  if (!validated.ok) {
    return {
      ...candidate,
      minPrice: null,
      maxPrice: null,
      confidence: 0.35,
      confidenceLevel: 'LOW',
    }
  }
  return validated.data
}
