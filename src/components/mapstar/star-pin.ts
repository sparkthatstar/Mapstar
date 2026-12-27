export type PinState = 'AVAILABLE' | 'COMING_SOON' | 'UNAVAILABLE'

export function getPinState(status: string): PinState {
  switch (status) {
    case 'AVAILABLE':
    case 'VERIFIED':
      return 'AVAILABLE'
    case 'COMING_SOON':
    case 'UNDER_INSPECTION':
      return 'COMING_SOON'
    case 'RECENTLY_LET':
    case 'DELISTED':
    case 'UNAVAILABLE':
      return 'UNAVAILABLE'
    default:
      return 'AVAILABLE'
  }
}

// Single neutral palette for every pin state: status is carried by the
// listing text, not by color-coding houses.
const NEUTRAL_PIN_COLORS = {
  primary: '#3B6FE0',
  dark: '#2A54BF',
  houseFill: '#1E3355',
  starFill: '#FFFFFF',
  halo: '#3B6FE0',
}

export const PIN_COLORS = {
  AVAILABLE: NEUTRAL_PIN_COLORS,
  COMING_SOON: NEUTRAL_PIN_COLORS,
  UNAVAILABLE: NEUTRAL_PIN_COLORS,
}

/**
 * Generates an SVG Data URI / Image for Mapbox Native Symbol Layer.
 * Specifications:
 * - Round circular outer badge (radius ~22)
 * - Simple, clean geometric house shape that touches the inner edges of the circle:
 *   - Roof apex touches upper arc
 *   - Eaves touch left & right arcs
 *   - Base touches lower arc
 * - Inscribed Mapstar Star neatly positioned inside the house body
 * - Needle pointer at bottom anchored exactly at the contact point (tip coordinate)
 */
export function generateStarHouseSvg(state: PinState, featured = false): string {
  const colors = PIN_COLORS[state]
  const strokeHighlight = featured ? '#F2CA5C' : '#FFFFFF'
  const strokeWidth = featured ? 2.5 : 1.8

  return `<svg width="48" height="58" viewBox="0 0 48 58" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Drop Shadow for crisp 3D popping on vector tiles -->
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.38"/>
    </filter>
    <linearGradient id="circleGrad-${state}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${colors.primary}"/>
      <stop offset="100%" stop-color="${colors.dark}"/>
    </linearGradient>
  </defs>

  <!-- Pin Group with Shadow -->
  <g filter="url(#shadow)">
    <!-- Bottom Needle Pointer (Anchors with 100% precision at (24, 56)) -->
    <path d="M 19 44 L 24 55 L 29 44 Z" fill="${colors.dark}" stroke="${strokeHighlight}" stroke-width="0.8" stroke-linejoin="round"/>

    <!-- Round Outer Badge (Center 24, 24, Radius 21) -->
    <circle cx="24" cy="24" r="21" fill="url(#circleGrad-${state})" stroke="${strokeHighlight}" stroke-width="${strokeWidth}"/>

    <!-- Subtle inner glass highlight ring -->
    <circle cx="24" cy="24" r="19.5" fill="none" stroke="#FFFFFF" stroke-width="0.75" opacity="0.4"/>

    <!-- Simple, Clean House Shape touching the circle edges:
         Apex at (24, 7), Eaves at (7, 21) and (41, 21), Base at (10, 39) to (38, 39) -->
    <!-- Roof -->
    <polygon points="24,6 42,21 6,21" fill="${colors.houseFill}" opacity="0.95"/>
    <polyline points="6,21 24,6 42,21" fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round" opacity="0.85"/>

    <!-- House Body (touching lower circle bounds) -->
    <polygon points="9,21 39,21 37,39 11,39" fill="${colors.houseFill}" opacity="0.95"/>

    <!-- Neatly Inscribed Mapstar 5-Point Star inside the house body/center:
         Centered at (24, 27) with radius ~8.5 -->
    <!-- Star Path coordinates centered at 24, 27 -->
    <path d="M 24 18.5 
             L 26.2 24.2 
             L 32.3 24.6 
             L 27.6 28.5 
             L 29.1 34.5 
             L 24 31.2 
             L 18.9 34.5 
             L 20.4 28.5 
             L 15.7 24.6 
             L 21.8 24.2 Z" 
          fill="#FFFFFF" 
          stroke="${colors.houseFill}" 
          stroke-width="0.75" 
          stroke-linejoin="round"/>

    <!-- Little cozy house door at the bottom of the star -->
    <rect x="22.5" y="34" width="3" height="5" rx="0.75" fill="#FFFFFF" opacity="0.9"/>
  </g>
</svg>`
}

export const MAP_PIN_CATEGORIES = [
  'REAL_ESTATE',
  'CARS',
  'LAND',
  'PHONES',
  'ELECTRONICS',
  'OTHER',
] as const

export type MapPinCategory = (typeof MAP_PIN_CATEGORIES)[number]

export function normalizePinCategory(category?: string | null): MapPinCategory {
  const c = String(category || '').toUpperCase()
  if (c === 'CARS' || c === 'VEHICLES') return 'CARS'
  if (c === 'LAND') return 'LAND'
  if (c === 'PHONES') return 'PHONES'
  if (c === 'ELECTRONICS') return 'ELECTRONICS'
  if (c === 'OTHER') return 'OTHER'
  return 'REAL_ESTATE'
}

/**
 * Category-specific Mapstar SVG pins:
 * - REAL_ESTATE uses the dedicated House+Star pin (`generateStarHouseSvg`)
 * - CARS uses a sleek car silhouette with a crisp Mapstar star in it
 * - LAND, PHONES, ELECTRONICS, and OTHER each have tailored icons with a star
 */
export function generateCategoryPinSvg(
  category: MapPinCategory,
  state: PinState,
  featured = false
): string {
  if (category === 'REAL_ESTATE') {
    return generateStarHouseSvg(state, featured)
  }

  const colors = PIN_COLORS[state]
  const strokeHighlight = featured ? '#F2CA5C' : '#FFFFFF'
  const strokeWidth = featured ? 2.5 : 1.8
  const gradId = `circleGrad-${category}-${state}`
  const shadowId = `shadow-${category}-${state}`

  let innerArt = ''
  if (category === 'CARS') {
    // Sleek car silhouette with Mapstar star inscribed inside
    innerArt = `
      <!-- Car roof & windshield -->
      <path d="M 14 21 L 17.5 14.5 Q 19 13 21.5 13 L 26.5 13 Q 29 13 30.5 14.5 L 34 21 Z" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
      <!-- Car body -->
      <rect x="8.5" y="20" width="31" height="10.5" rx="3.2" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.1"/>
      <!-- Wheels -->
      <circle cx="15" cy="31.5" r="3.4" fill="#0F1B2D" stroke="#FFFFFF" stroke-width="1.2"/>
      <circle cx="33" cy="31.5" r="3.4" fill="#0F1B2D" stroke="#FFFFFF" stroke-width="1.2"/>
      <!-- Headlights -->
      <circle cx="11" cy="24.5" r="1.2" fill="#FDE68A"/>
      <circle cx="37" cy="24.5" r="1.2" fill="#FDE68A"/>
      <!-- Mapstar Star inside car -->
      <path d="M 24 19.5 L 25.5 23.3 L 29.6 23.6 L 26.5 26.2 L 27.5 30.1 L 24 27.9 L 20.5 30.1 L 21.5 26.2 L 18.4 23.6 L 22.5 23.3 Z" fill="#FFFFFF"/>
    `
  } else if (category === 'LAND') {
    // Land plot / terrain badge with Mapstar star
    innerArt = `
      <polygon points="10,33 17,18 24,25 31,15 38,33" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
      <line x1="9" y1="35" x2="39" y2="35" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M 24 20.5 L 25.4 24.1 L 29.2 24.4 L 26.3 26.8 L 27.2 30.5 L 24 28.4 L 20.8 30.5 L 21.7 26.8 L 18.8 24.4 L 22.6 24.1 Z" fill="#FFFFFF"/>
    `
  } else if (category === 'PHONES') {
    // Smartphone outline with Mapstar star on screen
    innerArt = `
      <rect x="15.5" y="10" width="17" height="28" rx="3" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.2"/>
      <line x1="21.5" y1="12.5" x2="26.5" y2="12.5" stroke="#FFFFFF" stroke-width="1" stroke-linecap="round"/>
      <circle cx="24" cy="35.3" r="1.2" fill="#FFFFFF"/>
      <path d="M 24 17.5 L 25.6 21.6 L 29.9 21.9 L 26.6 24.7 L 27.6 28.9 L 24 26.5 L 20.4 28.9 L 21.4 24.7 L 18.1 21.9 L 22.4 21.6 Z" fill="#FFFFFF"/>
    `
  } else if (category === 'ELECTRONICS') {
    // Laptop / Display outline with Mapstar star
    innerArt = `
      <rect x="11" y="13" width="26" height="17.5" rx="2.2" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.2"/>
      <path d="M 8 33 L 40 33 L 38 35.5 L 10 35.5 Z" fill="#FFFFFF" opacity="0.92"/>
      <path d="M 24 16 L 25.4 19.7 L 29.3 20 L 26.3 22.5 L 27.2 26.3 L 24 24.1 L 20.8 26.3 L 21.7 22.5 L 18.7 20 L 22.6 19.7 Z" fill="#FFFFFF"/>
    `
  } else {
    // General marketplace / package box with Mapstar star
    innerArt = `
      <rect x="12" y="14" width="24" height="21" rx="3" fill="${colors.houseFill}" stroke="#FFFFFF" stroke-width="1.2"/>
      <line x1="12" y1="19.5" x2="36" y2="19.5" stroke="#FFFFFF" stroke-width="1" opacity="0.75"/>
      <path d="M 24 21.2 L 25.4 24.8 L 29.2 25.1 L 26.3 27.5 L 27.2 31.2 L 24 29.1 L 20.8 31.2 L 21.7 27.5 L 18.8 25.1 L 22.6 24.8 Z" fill="#FFFFFF"/>
    `
  }

  return `<svg width="48" height="58" viewBox="0 0 48 58" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="${shadowId}" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.38"/>
    </filter>
    <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${colors.primary}"/>
      <stop offset="100%" stop-color="${colors.dark}"/>
    </linearGradient>
  </defs>
  <g filter="url(#${shadowId})">
    <path d="M 19 44 L 24 55 L 29 44 Z" fill="${colors.dark}" stroke="${strokeHighlight}" stroke-width="0.8" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="21" fill="url(#${gradId})" stroke="${strokeHighlight}" stroke-width="${strokeWidth}"/>
    <circle cx="24" cy="24" r="19.5" fill="none" stroke="#FFFFFF" stroke-width="0.75" opacity="0.4"/>
    ${innerArt}
  </g>
</svg>`
}
