'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
  Map as MapIcon,
  List,
  SlidersHorizontal,
  Search,
  Star,
  LogIn,
  LogOut,
  User as UserIcon,
  UserPlus,
  ChevronDown,
  Shield,
  LayoutGrid,
  CheckCircle2,
  Sparkles,
  Droplet,
  Zap,
  X,
  HelpCircle,
  Plus,
  Bookmark,
  Car,
  Home as HomeIcon,
  Smartphone,
  Shirt,
  Sofa,
  Package,
  ShoppingBag,
  Scale,
  Wifi,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import ListingCard from '@/components/mapstar/listing-card'
import ListingDetail from '@/components/mapstar/listing-detail'
import SavedListingsSheet from '@/components/mapstar/saved-listings-sheet'
import type { SavedListingEntry, StoredSavedListing } from '@/components/mapstar/saved-listings-sheet'
import FilterPanel, { DEFAULT_FILTERS, FilterState } from '@/components/mapstar/filter-panel'
import LoginSignupDialog, { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import WelcomeOnboardingModal from '@/components/mapstar/welcome-onboarding-modal'
import NewUserBanner from '@/components/mapstar/new-user-banner'
import BottomNavigation, { NavTab } from '@/components/mapstar/bottom-navigation'
import type { PendingDirectMessage } from '@/components/mapstar/chat-view'
import type { CallTarget } from '@/components/mapstar/call-overlay'
import MapstarAppIcon from '@/components/mapstar/app-icon'
import FestiveMapstarBrand from '@/components/mapstar/festive-brand'
import MarketplaceShowcase from '@/components/mapstar/marketplace-showcase'
import UserProfileDialog, { UserProfileData } from '@/components/mapstar/user-profile-dialog'
import { MOCK_LISTINGS, MockListing, formatNaira } from '@/lib/mock-data'
import {
  LISTING_CATEGORIES,
  MARKETPLACE_CATEGORIES,
  getCategoryMeta,
  isValidCategory,
  normalizeCategory,
  type MarketplaceBrowseCategory,
} from '@/lib/categories'
import { toast } from 'sonner'

// Heavy tabs and overlays are loaded on demand so the first screen stays light.
// Previously every tab (chat, profile, settings, admin) was mounted on load,
// which also started all of their polling loops while the user was on Listings.
const ChatView = dynamic(() => import('@/components/mapstar/chat-view'), { ssr: false })
const MeView = dynamic(() => import('@/components/mapstar/me-view'), { ssr: false })
const StarPowerView = dynamic(() => import('@/components/mapstar/star-power-view'), { ssr: false })
const SettingsView = dynamic(() => import('@/components/mapstar/settings-view'), { ssr: false })
const CallOverlay = dynamic(() => import('@/components/mapstar/call-overlay'), { ssr: false })
const ListPropertyDialog = dynamic(() => import('@/components/mapstar/list-property-dialog'), { ssr: false })
const NotificationManager = dynamic(() => import('@/components/mapstar/notification-manager'), { ssr: false })

// Interactive Google Maps & Turn-by-Turn Directions Component
const MapView = dynamic(() => import('@/components/mapstar/map-view'), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex flex-col items-center justify-center bg-[#F6F9FF] dark:bg-[#0B1220] text-sm text-[#2E4A68] dark:text-[#7F9CC4] gap-2">
      <div className="h-6 w-6 border-2 border-[#3B6FE0] border-t-transparent rounded-full animate-spin" />
      <span>Loading Google Maps NavigationÃ¢â‚¬Â¦</span>
    </div>
  ),
})

type ViewMode = 'list' | 'map'

const CITIES = [
  { id: 'Owerri', label: 'Owerri', center: [5.497, 7.025] as [number, number], state: 'Imo' },
  { id: 'Enugu', label: 'Enugu', center: [6.454, 7.516] as [number, number], state: 'Enugu' },
]

export default function Home() {
  const [view, setView] = useState<ViewMode>('list')
  const [activeCategory, setActiveCategory] = useState<MarketplaceBrowseCategory>('ALL')
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_FILTERS })
  const [filterOpen, setFilterOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [mapMounted, setMapMounted] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeCity, setActiveCity] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [fees, setFees] = useState<any>(null)
  const [showQuickFilters, setShowQuickFilters] = useState(false)

  // Listings state (fetched live from Supabase PostgreSQL database)
  const [listingsData, setListingsData] = useState<MockListing[]>([])

  // User auth state
  const [user, setUser] = useState<AuthedUser | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')

  // List property dialog state
  const [listPropertyOpen, setListPropertyOpen] = useState(false)

  // Interactive Onboarding & User Guide Modal state
  const [onboardingOpen, setOnboardingOpen] = useState(false)

  // Bottom Layer Navigation state
  const [bottomTab, setBottomTab] = useState<NavTab>('listings')

  // In-app voice calling state (Feature 5)
  const [activeCallTarget, setActiveCallTarget] = useState<CallTarget | null>(null)
  const handleCallClosed = useCallback(() => setActiveCallTarget(null), [])

  // Direct messaging from listing detail -> ChatView
  const [pendingDirectMessage, setPendingDirectMessage] = useState<PendingDirectMessage | null>(null)
  const [sellerProfileOpen, setSellerProfileOpen] = useState(false)
  const [sellerProfileUser, setSellerProfileUser] = useState<UserProfileData | null>(null)

  // Functional saved / bookmarked listings state.
  // Stored entries carry a small snapshot (title/category/photo/price) captured at
  // save time. Once a listings load succeeds, entries whose listing no longer
  // exists (deleted/delisted) are pruned from storage and do not remain saved.
  const [savedStored, setSavedStored] = useState<StoredSavedListing[]>([])
  const [savedSheetOpen, setSavedSheetOpen] = useState(false)
  const [listingsLoaded, setListingsLoaded] = useState(false)
  const [listingsLoadSucceeded, setListingsLoadSucceeded] = useState(false)
  // Which user's saved listings have already been synced from the backend.
  const savedSyncUserRef = useRef<string | null>(null)
  // False once the saved-listings API is unavailable (e.g. table not migrated
  // yet) so toggles stay local-only instead of failing on every save.
  const savedSyncAvailableRef = useRef(true)
  // Listing ids that don't exist in the backend (demo/mock data): local-only.
  const savedLocalOnlyRef = useRef<Set<string>>(new Set())

  const savedListingIds = useMemo(() => savedStored.map((s) => s.id), [savedStored])

  // One resolved list drives every saved-listings count (floating badge + sheet),
  // so the number shown always matches what is actually displayed. Deleted
  // listings (absent after a successful load) are excluded here immediately and
  // pruned from storage in the fetch handler below.
  const savedEntries = useMemo<SavedListingEntry[]>(() => {
    const entries: SavedListingEntry[] = []
    for (const snapshot of savedStored) {
      const listing = listingsData.find((l) => l.id === snapshot.id)
      if (listing) {
        entries.push({ kind: 'listing', listing })
      } else if (!listingsLoadSucceeded) {
        entries.push({ kind: 'unavailable', id: snapshot.id, pending: !listingsLoaded, snapshot })
      }
    }
    return entries
  }, [savedStored, listingsData, listingsLoaded, listingsLoadSucceeded])
  const savedCount = savedEntries.length

  // Post Listing button access: any active user can sell vehicles & marketplace items;
  // approved agents/admins can also publish real estate listings.
  const canPostListings = Boolean(
    user &&
      (!user.status || user.status === 'ACTIVE') &&
      (user.role === 'ADMIN' ||
        user.agentApprovalStatus === 'APPROVED' ||
        user.role === 'AGENT' ||
        user.role === 'LANDLORD' ||
        user.canSellCars !== false),
  )

  // Saved-listings storage: guests use the legacy device-local key; signed-in
  // users sync to the backend (/api/saved-listings) and cache per-user locally.
  const SAVED_GUEST_KEY = 'mapstar_saved_listings'
  function savedStorageKey(userId: string | null | undefined) {
    return userId ? `mapstar_saved_listings_${userId}` : SAVED_GUEST_KEY
  }
  function parseStoredSaved(raw: string | null): StoredSavedListing[] {
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const normalized: StoredSavedListing[] = []
    const seen = new Set<string>()
    for (const item of parsed as unknown[]) {
      let entry: StoredSavedListing | null = null
      if (typeof item === 'string' && item) {
        entry = { id: item }
      } else if (item && typeof item === 'object' && typeof (item as StoredSavedListing).id === 'string') {
        const rawEntry = item as StoredSavedListing
        entry = {
          id: rawEntry.id,
          category: isValidCategory(rawEntry.category) ? normalizeCategory(rawEntry.category) : undefined,
          title: typeof rawEntry.title === 'string' ? rawEntry.title : undefined,
          area: typeof rawEntry.area === 'string' ? rawEntry.area : undefined,
          city: typeof rawEntry.city === 'string' ? rawEntry.city : undefined,
          annualRent: typeof rawEntry.annualRent === 'number' ? rawEntry.annualRent : undefined,
          photoUrl: typeof rawEntry.photoUrl === 'string' ? rawEntry.photoUrl : undefined,
        }
      }
      if (entry && !seen.has(entry.id)) {
        seen.add(entry.id)
        normalized.push(entry)
      }
    }
    return normalized
  }
  function readStoredSaved(key: string): StoredSavedListing[] {
    try {
      return parseStoredSaved(localStorage.getItem(key))
    } catch {}
    return []
  }
  function persistStoredSaved(entries: StoredSavedListing[], userId: string | null | undefined) {
    try {
      const key = savedStorageKey(userId)
      if (entries.length > 0) {
        localStorage.setItem(key, JSON.stringify(entries))
      } else {
        localStorage.removeItem(key)
      }
    } catch {}
  }

  // Load saved listings from localStorage on mount (guest key; the sync effect
  // below replaces/merges them once a signed-in user is known).
  useEffect(() => {
    setSavedStored(readStoredSaved(SAVED_GUEST_KEY))
  }, [])

  // Sync saved listings with the backend for the signed-in user: fetch the
  // account's saves, push up any guest/local-only saves, then cache per-user.
  // If the backend is unavailable, local saves keep working untouched.
  useEffect(() => {
    const uid = user?.id
    if (!uid || savedSyncUserRef.current === uid) return
    savedSyncUserRef.current = uid
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/saved-listings', { cache: 'no-store' })
        if (!res.ok) throw new Error('saved-listings sync unavailable')
        const data = await res.json()
        const remoteIds: string[] = Array.isArray(data.listingIds)
          ? data.listingIds.filter((x: unknown): x is string => typeof x === 'string')
          : []

        const pooled = new Map<string, StoredSavedListing>()
        for (const e of [...readStoredSaved(SAVED_GUEST_KEY), ...readStoredSaved(savedStorageKey(uid))]) {
          pooled.set(e.id, e)
        }
        const localEntries = [...pooled.values()]

        for (const entry of localEntries) {
          if (!remoteIds.includes(entry.id)) {
            await fetch('/api/saved-listings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ listingId: entry.id }),
            }).catch(() => null)
          }
        }

        if (cancelled) return
        const merged: StoredSavedListing[] = []
        const seen = new Set<string>()
        for (const e of [...localEntries, ...remoteIds.map((id) => ({ id }) as StoredSavedListing)]) {
          if (!seen.has(e.id)) {
            seen.add(e.id)
            merged.push(pooled.get(e.id) ?? e)
          }
        }
        setSavedStored(merged)
        persistStoredSaved(merged, uid)
        try {
          localStorage.removeItem(SAVED_GUEST_KEY)
        } catch {}
      } catch {
        // Backend unavailable (e.g. SavedListing table not migrated yet):
        // keep local saves and stop attempting sync until next login/reload.
        savedSyncAvailableRef.current = false
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user?.id])

  function toggleSaveListing(id: string) {
    const prevEntries = savedStored
    const wasSaved = prevEntries.some((s) => s.id === id)
    setSavedStored((prev) => {
      const exists = prev.some((s) => s.id === id)
      let next: StoredSavedListing[]
      if (exists) {
        next = prev.filter((s) => s.id !== id)
      } else {
        const listing = listingsData.find((l) => l.id === id)
        next = [
          ...prev,
          listing
            ? {
                id: listing.id,
                category: normalizeCategory(listing.category),
                title: listing.title,
                area: listing.area,
                city: listing.city,
                annualRent: listing.annualRent,
                photoUrl: listing.photoUrls?.[0],
              }
            : { id },
        ]
      }
      persistStoredSaved(next, user?.id)
      if (exists) {
        toast.info('Removed from saved listings')
      } else {
        toast.success('Listing saved! Access anytime from the floating Saved button on bottom left.')
      }
      return next
    })

    // Signed-in users also sync the change to their account. The local save
    // always stands: sync failures never roll it back. A 404 means the listing
    // only exists as local/demo data (mark local-only); other failures turn
    // sync off quietly until the next login/reload probe.
    if (user?.id && savedSyncAvailableRef.current && !savedLocalOnlyRef.current.has(id)) {
      const request = wasSaved
        ? fetch(`/api/saved-listings?listingId=${encodeURIComponent(id)}`, { method: 'DELETE' })
        : fetch('/api/saved-listings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ listingId: id }),
          })
      request
        .then((res) => {
          if (res.status === 404) {
            savedLocalOnlyRef.current.add(id)
            return
          }
          if (!res.ok) throw new Error('sync failed')
        })
        .catch(() => {
          savedSyncAvailableRef.current = false
          toast.info('Saved on this device — account sync is unavailable right now.')
        })
    }
  }

  function clearAllSaved() {
    setSavedStored([])
    persistStoredSaved([], user?.id)
    toast.info('All saved listings cleared')

    if (user?.id && savedSyncAvailableRef.current) {
      fetch('/api/saved-listings', { method: 'DELETE' })
        .then((res) => {
          if (!res.ok) throw new Error('sync failed')
        })
        .catch(() => {
          savedSyncAvailableRef.current = false
          toast.info('Cleared on this device — account sync is unavailable right now.')
        })
    }
  }

  // Sync tab with URL search parameter (?tab=chat, ?tab=me, ?tab=settings, etc.) on initial mount and back/forward
  useEffect(() => {
    function readTabFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search)
        const tabParam = params.get('tab') as NavTab | null
        if (tabParam && ['listings', 'chat', 'me', 'settings', 'star_power'].includes(tabParam)) {
          setBottomTab(tabParam)
        }
      } catch {}
    }

    readTabFromUrl()
    window.addEventListener('popstate', readTabFromUrl)
    return () => window.removeEventListener('popstate', readTabFromUrl)
  }, [])

  function handleTabChange(tab: NavTab) {
    setBottomTab(tab)

    // Update URL query parameter seamlessly without triggering full page reload
    try {
      const url = new URL(window.location.href)
      if (tab === 'listings') {
        url.searchParams.delete('tab')
      } else {
        url.searchParams.set('tab', tab)
      }
      window.history.pushState({}, '', url.toString())
    } catch {}
  }

  // Automatically welcome new users on first visit (only once)
  useEffect(() => {
    try {
      const hasSeen = localStorage.getItem('mapstar_has_seen_onboarding')
      if (!hasSeen) {
        const timer = setTimeout(() => {
          setOnboardingOpen(true)
        }, 750)
        return () => clearTimeout(timer)
      }
    } catch {}
  }, [])

  // Mount the heavy map bundle only after the user actually opens Map view.
  // List-only visitors never download Mapbox.
  useEffect(() => {
    if (view === 'map') setMapMounted(true)
  }, [view])

  // Removed auto-pick override since 'ALL' shows everything by default.

  // Load fee config (admin-regulated) for the listing detail fee breakdown
  useEffect(() => {
    fetch('/api/fees', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setFees(d.config))
      .catch(() => {})
  }, [])

  // Load listings from API (fetches saved custom listings + mock listings)
  useEffect(() => {
    fetch('/api/listings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.listings && Array.isArray(d.listings)) {
          setListingsData(d.listings)
          setListingsLoadSucceeded(true)
          // Prune saved entries whose listing no longer exists (deleted/delisted):
          // they must not remain saved. Only on a successful load Ã¢â‚¬â€ never wipe
          // saved listings because a fetch failed.
          const liveIds = new Set<string>((d.listings as MockListing[]).map((l) => l.id))
          setSavedStored((prev) => {
            const next = prev.filter((s) => liveIds.has(s.id))
            if (next.length === prev.length) return prev
            // Mount-time closure: persist to the guest key; the login sync
            // effect rewrites the per-user key once the user is known.
            persistStoredSaved(next, null)
            return next
          })
        }
      })
      .catch(() => {})
      .finally(() => setListingsLoaded(true))
  }, [])

  // Load current user on mount with instant local cache rehydration
  useEffect(() => {
    try {
      const cached = localStorage.getItem('mapstar_user')
      if (cached) {
        setUser(JSON.parse(cached))
      }
    } catch {}

    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setUser(d.user)
          try {
            localStorage.setItem('mapstar_user', JSON.stringify(d.user))
          } catch {}
        }
      })
      .catch(() => {})
  }, [])

  function updateUser(newUser: AuthedUser | null) {
    setUser(newUser)
    try {
      if (newUser) {
        localStorage.setItem('mapstar_user', JSON.stringify(newUser))
      } else {
        localStorage.removeItem('mapstar_user')
      }
    } catch {}
    if (!newUser) {
      // Signed out: drop the account-synced saves from view and fall back to
      // this device's guest saves, so another account on this device starts clean.
      savedSyncUserRef.current = null
      savedSyncAvailableRef.current = true
      savedLocalOnlyRef.current.clear()
      setSavedStored(readStoredSaved(SAVED_GUEST_KEY))
    }
  }

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      updateUser(null)
    }
  }

  function handleListingCreated(newListing: MockListing, updatedUser?: AuthedUser) {
    setListingsData((prev) => [newListing, ...prev])
    if (updatedUser) {
      updateUser(updatedUser)
    }
    openListing(newListing.id)
  }

  // Filtered listings
  const filtered = useMemo(() => {
    let r = listingsData.filter((l) => {
      if (activeCategory !== 'ALL' && normalizeCategory(l.category) !== activeCategory) return false
      if (activeCity && l.city !== activeCity) return false
      if (filters.city && l.city !== filters.city) return false
      const itemCategory = normalizeCategory(l.category)
      if (l.annualRent < filters.minRent) return false
      if (filters.maxRent > 0 && l.annualRent > filters.maxRent) return false
      if (!filters.statuses.includes(l.status)) return false
      if (filters.featuredOnly && !l.featured) return false
      if (filters.has360 && !l.has360Tour) return false
      if (filters.hasVideo && !l.hasVideoWalkthrough) return false
      // House-only filters apply only to houses (vehicles/items pass through),
      // so one filter set stays useful in the All view and every category.
      if (itemCategory === 'REAL_ESTATE') {
        if (filters.propertyTypes.length && !filters.propertyTypes.includes(l.propertyType)) return false
        if (filters.verifiedOnly && !l.physicallyVerified) return false
        if (filters.fairPriceOnly && !l.fairPriceBadge) return false
        if (filters.furnished && !l.furnished) return false
        if (filters.hasBorehole && !l.hasBorehole) return false
        if (filters.hasPrepaidMeter && !l.hasPrepaidMeter) return false
        if (filters.hasInsideToilet && !l.hasInsideToilet) return false
        if (filters.hasCCTV && !l.hasCCTV) return false
        if (filters.hasGenerator && !l.hasGenerator) return false
        if (filters.hasWiFi && !l.hasWiFi) return false
      }
      // Condition applies to vehicles/marketplace items.
      if (itemCategory !== 'REAL_ESTATE' && filters.conditions.length) {
        const condition = String(l.details?.condition || l.propertyType || '')
        if (!filters.conditions.includes(condition)) return false
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase()
        const searchable = [
          l.title,
          l.description,
          l.area,
          l.city,
          l.propertyType,
          l.details?.brand,
          l.details?.make,
          l.details?.model,
          l.details?.subcategory,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!searchable.includes(q)) return false
      }
      return true
    })
    switch (filters.sort) {
      case 'price_asc':
        r = [...r].sort((a, b) => a.annualRent - b.annualRent)
        break
      case 'price_desc':
        r = [...r].sort((a, b) => b.annualRent - a.annualRent)
        break
      case 'newest':
        r = [...r].reverse()
        break
    }
    return r
  }, [listingsData, filters, activeCity, searchQuery, activeCategory])

  // Filter options derived from the loaded listings (cities / conditions present in data)
  const availableCities = useMemo(
    () => [...new Set(listingsData.map((l) => l.city).filter(Boolean))].sort(),
    [listingsData],
  )
  const availableConditions = useMemo(
    () =>
      [
        ...new Set(
          listingsData
            .filter((l) => normalizeCategory(l.category) !== 'REAL_ESTATE')
            .map((l) => String(l.details?.condition || l.propertyType || ''))
            .filter(Boolean),
        ),
      ].sort(),
    [listingsData],
  )

  const selected = useMemo(
    () => filtered.find((l) => l.id === selectedId) ?? listingsData.find((l) => l.id === selectedId) ?? null,
    [selectedId, filtered, listingsData]
  )

  // Computed fees for the selected listing
  const computedFees = useMemo(() => {
    if (!selected || !fees) return null
    const successFee = Math.round((selected.annualRent * fees.successFeePercent) / 100)
    const stampDuty = Math.round((selected.annualRent * fees.stampDutyPercent) / 100)
    return {
      successFee,
      stampDuty,
      memberServiceFee: fees.memberServiceFeeNaira,
      agreementFee: fees.agreementFeeNaira,
      totalMemberPays:
        selected.annualRent + selected.cautionFee + stampDuty + fees.memberServiceFeeNaira + fees.agreementFeeNaira,
      totalLandlordReceives: selected.annualRent - successFee,
    }
  }, [selected, fees])

  function openListing(id: string) {
    setSelectedId(id)
    setDetailOpen(true)
  }

  function handleSelectFromCard(id: string) {
    setSelectedId(id)
  }

  function patchFilters(p: Partial<FilterState>) {
    setFilters((f) => ({ ...f, ...p }))
  }

  function resetFilters() {
    setFilters({ ...DEFAULT_FILTERS })
    setSearchQuery('')
    setActiveCity(null)
  }

  const mapCenter: [number, number] = activeCity
    ? CITIES.find((c) => c.id === activeCity)?.center ?? [5.497, 7.025]
    : [5.497, 7.025]

  const counts = useMemo(() => {
    return {
      available: listingsData.filter((l) => l.status === 'AVAILABLE' || l.status === 'VERIFIED').length,
      comingSoon: listingsData.filter((l) => l.status === 'COMING_SOON').length,
      inspection: listingsData.filter((l) => l.status === 'UNDER_INSPECTION').length,
      let_: listingsData.filter((l) => l.status === 'RECENTLY_LET').length,
    }
  }, [listingsData])

  const activeFilterCount = useMemo(() => {
    let c = 0
    if (filters.city !== null) c++
    if (filters.propertyTypes.length > 0) c += filters.propertyTypes.length
    if (filters.minRent > 0 || filters.maxRent < 2000000) c++
    if (filters.statuses.length < 5) c++
    if (filters.verifiedOnly) c++
    if (filters.featuredOnly) c++
    if (filters.fairPriceOnly) c++
    if (filters.has360) c++
    if (filters.hasVideo) c++
    if (filters.furnished) c++
    if (filters.hasBorehole) c++
    if (filters.hasPrepaidMeter) c++
    if (filters.hasInsideToilet) c++
    if (filters.hasCCTV) c++
    if (filters.hasGenerator) c++
    if (filters.hasWiFi) c++
    return c
  }, [filters])

  const activeQuickFilterCount = useMemo(() => {
    let c = 0
    if (filters.verifiedOnly) c++
    if (filters.fairPriceOnly) c++
    if (filters.hasBorehole) c++
    if (filters.hasPrepaidMeter) c++
    if (filters.hasWiFi) c++
    return c
  }, [filters])

  // Ordered tabs available for swiping/sliding gestures
  const swipeableTabs = useMemo(() => {
    const list: NavTab[] = ['listings', 'chat']
    if (user?.role === 'ADMIN') {
      list.push('star_power')
    }
    list.push('me', 'settings')
    return list
  }, [user?.role])

  const [touchStart, setTouchStart] = useState<{ x: number; y: number; time: number } | null>(null)
  const [dragOffset, setDragOffset] = useState<number>(0)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  // Slide tracking scoped to the category pill row only (see Category row JSX).
  const categoryTouchRef = useRef<{ x: number; y: number; time: number } | null>(null)

  function handleTouchStart(e: React.TouchEvent) {
    // Strictly disable swiping between tabs when user is inside Star Power
    if (bottomTab === 'star_power') {
      return
    }

    if (e.touches.length === 1) {
      const target = e.touches[0].target as HTMLElement | null
      // Do not initiate gesture if touching interactive components, map, inputs, or chat message rows
      if (
        target &&
        (target.closest('[role="slider"]') ||
          target.closest('button') ||
          target.closest('.mapboxgl-canvas') ||
          target.closest('.mapboxgl-map') ||
          target.closest('input[type="range"]') ||
          target.closest('input') ||
          target.closest('textarea') ||
          target.closest('[data-no-swipe="true"]') ||
          target.closest('[data-swipeable-row="true"]') ||
          target.closest('.chat-message-feed') ||
          target.closest('[data-chat-feed="true"]') ||
          target.closest('[data-messages-container="true"]') ||
          target.closest('[data-star-power="true"]') ||
          (bottomTab === 'chat' && target.closest('[data-chat-feed="true"]')))
      ) {
        return
      }

      setTouchStart({
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
      })
      setDragOffset(0)
      setIsDragging(false)
    }
  }

  function handleTouchMove(e: React.TouchEvent) {
    // Strictly disable swiping between tabs when user is inside Star Power
    if (bottomTab === 'star_power') {
      return
    }

    if (!touchStart || e.touches.length === 0) return

    const currentX = e.touches[0].clientX
    const currentY = e.touches[0].clientY
    const deltaX = currentX - touchStart.x
    const deltaY = currentY - touchStart.y

    // If vertical scrolling is dominant, abort horizontal swipe
    if (Math.abs(deltaY) > Math.abs(deltaX) * 1.15 && !isDragging) {
      setTouchStart(null)
      setDragOffset(0)
      setIsDragging(false)
      return
    }

    const currentIndex = swipeableTabs.indexOf(bottomTab)
    if (currentIndex === -1) return

    // Resist dragging beyond boundaries
    let boundedDeltaX = deltaX
    if ((currentIndex === 0 && deltaX > 0) || (currentIndex === swipeableTabs.length - 1 && deltaX < 0)) {
      boundedDeltaX = deltaX * 0.2 // rubber-band resistance
    }

    if (Math.abs(deltaX) > 8) {
      setIsDragging(true)
      setDragOffset(boundedDeltaX)
    }
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (!touchStart) {
      setDragOffset(0)
      setIsDragging(false)
      return
    }

    const elapsed = Date.now() - touchStart.time
    const currentOffset = dragOffset
    const currentIndex = swipeableTabs.indexOf(bottomTab)

    setTouchStart(null)
    setDragOffset(0)
    setIsDragging(false)

    if (currentIndex === -1) return

    // Thresholds: quick flick with 35px drag within 320ms OR smooth pull past 55px
    const isFlick = elapsed < 320 && Math.abs(currentOffset) > 35
    const isDragPastThreshold = Math.abs(currentOffset) > 55

    if (isFlick || isDragPastThreshold) {
      if (currentOffset < 0) {
        // Swiped / pulled LEFT -> Advance to next tab
        if (currentIndex < swipeableTabs.length - 1) {
          handleTabChange(swipeableTabs[currentIndex + 1])
        }
      } else if (currentOffset > 0) {
        // Swiped / pulled RIGHT -> Return to previous tab
        if (currentIndex > 0) {
          handleTabChange(swipeableTabs[currentIndex - 1])
        }
      }
    }
  }

  // Sliding across the category pills switches category and overrides tab
  // swiping — but only for touches that start on the category row. Swipes
  // anywhere else behave normally (tab carousel / vertical scroll).
  function handleCategoryTouchStart(e: React.TouchEvent) {
    e.stopPropagation()
    if (e.touches.length !== 1) return
    categoryTouchRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    }
  }

  function handleCategoryTouchEnd(e: React.TouchEvent) {
    e.stopPropagation()
    const start = categoryTouchRef.current
    categoryTouchRef.current = null
    if (!start) return
    const endX = e.changedTouches?.[0]?.clientX
    const endY = e.changedTouches?.[0]?.clientY
    if (endX === undefined || endY === undefined) return
    const deltaX = endX - start.x
    const deltaY = endY - start.y
    // Vertical/largely-non-horizontal gestures belong to row scroll/taps.
    if (Math.abs(deltaY) > Math.abs(deltaX) * 1.15) return
    const elapsed = Date.now() - start.time
    const isFlick = elapsed < 320 && Math.abs(deltaX) > 35
    const isDragPastThreshold = Math.abs(deltaX) > 55
    if (!isFlick && !isDragPastThreshold) return
    const browseOrder: MarketplaceBrowseCategory[] = ['ALL', ...LISTING_CATEGORIES]
    const catIndex = browseOrder.indexOf(activeCategory)
    if (catIndex === -1) return
    const nextIndex = deltaX < 0 ? catIndex + 1 : catIndex - 1
    if (nextIndex >= 0 && nextIndex < browseOrder.length) {
      setActiveCategory(browseOrder[nextIndex])
    }
  }

  const currentTabIndex = Math.max(0, swipeableTabs.indexOf(bottomTab))

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="flex flex-col h-screen h-[100dvh] max-h-[100dvh] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] overflow-hidden transition-colors duration-200"
    >
      {/* =========================================================================
          TOP UTILITY BAR (Ubuy-inspired) & MATURE FESTIVE HEADER
         ========================================================================= */}
      <div className="shrink-0 bg-[#0F1B2D] text-white/85 text-[10px] sm:text-[11px] py-1 px-3.5 sm:px-6 z-20 border-b border-white/10">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <span className="truncate font-medium">
            Mapstar Nigeria · Verified Sellers, Live Vehicle Auctions &amp; 36 States Coverage
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSavedSheetOpen(true)}
              className="hover:text-white transition cursor-pointer font-semibold"
            >
              Saved ({savedCount})
            </button>
            <span className="text-white/30">|</span>
            {user ? (
              <button
                type="button"
                onClick={() => handleTabChange('me')}
                className="hover:text-white transition cursor-pointer font-semibold truncate max-w-28"
              >
                {user.fullName?.split(' ')[0] || 'My Account'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login')
                  setAuthOpen(true)
                }}
                className="hover:text-white transition cursor-pointer font-semibold"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      </div>

      <header className="relative shrink-0 bg-white/95 dark:bg-[#0B1220]/95 border-b border-[#DCE7F7] dark:border-[#223250] py-2.5 px-3.5 sm:px-6 z-20 backdrop-blur-xl transition-colors shadow-2xs">
        <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#DC2626]/60 via-[#D97706]/80 to-[#16A34A]/60" />
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <FestiveMapstarBrand
            onClick={() => {
              setBottomTab('listings')
              resetFilters()
            }}
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOnboardingOpen(true)}
              className="inline-flex items-center justify-center h-8 w-8 sm:w-auto sm:px-2.5 rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#101A2B] text-[#2E4A68] dark:text-[#7F9CC4] hover:text-[#2A54BF] dark:hover:text-[#6E9BF8] text-xs font-semibold transition cursor-pointer"
              title="Quick Tour & Help"
              aria-label="Quick Tour & Help"
            >
              <HelpCircle className="h-4 w-4" />
              <span className="hidden sm:inline ml-1.5">Guide</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthMode('login')
                  setAuthOpen(true)
                } else {
                  setListPropertyOpen(true)
                }
              }}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#2A54BF] hover:bg-[#1E40AF] dark:bg-[#2E5CCB] dark:hover:bg-[#3B6FE0] text-white text-xs font-bold shadow-xs shadow-[#2A54BF]/25 transition cursor-pointer"
              title="List an item, vehicle, auction, or property"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Sell / List</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: WhatsApp-style Sliding Carousel Track */}
      <main className="flex-1 min-h-0 relative flex flex-col overflow-hidden pb-16">
        <div
          className="flex flex-row h-full w-full will-change-transform"
          style={{
            transform: `translateX(calc(-${currentTabIndex * 100}% + ${dragOffset}px))`,
            transition: isDragging ? 'none' : 'transform 0.35s cubic-bezier(0.25, 1, 0.5, 1)',
            touchAction: 'pan-y',
          }}
        >
          {swipeableTabs.map((tab) => (
            <div
              key={tab}
              className="w-full min-w-full max-w-full h-full flex flex-col overflow-hidden shrink-0"
              aria-hidden={bottomTab !== tab}
            >
              {/* TAB 1: Real-time Property Socials & Community Hub */}
              {tab === 'chat' && bottomTab === 'chat' && (
                <ChatView
                  user={user}
                  onOpenAuth={(mode) => {
                    setAuthMode(mode || 'login')
                    setAuthOpen(true)
                  }}
                  onOpenListingDetail={openListing}
                  onStartVoiceCall={(target) => setActiveCallTarget(target)}
                  pendingDirectMessage={pendingDirectMessage}
                  onConsumePendingDirectMessage={() => setPendingDirectMessage(null)}
                />
              )}

              {/* TAB: Settings & Platform Regulations */}
              {tab === 'settings' && bottomTab === 'settings' && (
                <SettingsView
                  user={user}
                  onOpenAuth={(mode) => {
                    setAuthMode(mode || 'login')
                    setAuthOpen(true)
                  }}
                  onLogout={handleLogout}
                  onOpenGuide={() => setOnboardingOpen(true)}
                />
              )}

              {/* TAB: Administrator Star Power Space */}
              {tab === 'star_power' && bottomTab === 'star_power' && (
                <StarPowerView
                  user={user}
                  onOpenListingDetail={openListing}
                />
              )}

              {/* TAB 2: User Profile / Me */}
              {tab === 'me' && bottomTab === 'me' && (
                <MeView
                  user={user}
                  onOpenAuth={(mode) => {
                    setAuthMode(mode || 'login')
                    setAuthOpen(true)
                  }}
                  onLogout={handleLogout}
                  onOpenListProperty={() => {
                    if (!user) {
                      setAuthMode('login')
                      setAuthOpen(true)
                    } else {
                      setListPropertyOpen(true)
                    }
                  }}
                  onUserUpdated={(updatedUser) => updateUser(updatedUser)}
                />
              )}

              {/* TAB 3: Main Listings Feed & Interactive Map */}
              {tab === 'listings' && bottomTab === 'listings' && (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* =========================================================================
                MIDDLE ROW: Search + Filter Bar
               ========================================================================= */}
            <div className="shrink-0 bg-white dark:bg-[#0B1220] border-b border-[#DCE7F7] dark:border-[#223250] px-3 py-2.5 sm:px-5 sm:py-3 z-10 transition-colors">
              <div className="flex flex-col gap-2.5 max-w-full mx-auto">
                {/* Unified Ubuy-style Search & Category Command Bar */}
                <div className="w-full flex items-center">
                  <div className="relative flex-1 flex items-center rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] shadow-2xs overflow-hidden focus-within:border-[#2A54BF] dark:focus-within:border-[#6E9BF8]">
                    <select
                      aria-label="Search department"
                      value={activeCategory}
                      onChange={(e) => setActiveCategory(e.target.value as MarketplaceBrowseCategory)}
                      className="hidden sm:block h-10 bg-[#EAF0FE]/70 dark:bg-[#101A2B] border-r border-[#DCE7F7] dark:border-[#223250] px-3 text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] focus:outline-none cursor-pointer shrink-0"
                    >
                      <option value="ALL">All Departments</option>
                      {LISTING_CATEGORIES.map((catId) => (
                        <option key={catId} value={catId}>
                          {MARKETPLACE_CATEGORIES[catId].shortLabel}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1 flex items-center">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#2E4A68] dark:text-[#7F9CC4] pointer-events-none" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                          activeCategory === 'ALL'
                            ? 'Search phones, laptops, cars, houses, fashion & more...'
                            : `Search ${getCategoryMeta(activeCategory).pluralLabel}, brand or city...`
                        }
                        className="h-10 pl-10 pr-24 text-xs bg-transparent border-0 text-slate-900 dark:text-slate-100 placeholder:text-[#2E4A68] dark:placeholder:text-[#7F9CC4] focus-visible:ring-0 focus-visible:ring-offset-0 rounded-none"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-22 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#2E4A68] dark:text-slate-500 dark:hover:text-slate-300 p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {/* Integrated Filter Trigger inside Search Bar */}
                      <button
                        onClick={() => setFilterOpen(true)}
                        className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          activeFilterCount > 0
                            ? 'bg-[#2A54BF] text-white shadow-xs dark:bg-[#2E5CCB]'
                            : 'bg-white dark:bg-[#101A2B] text-[#0F1B2D] dark:text-[#EAF2FF] hover:text-[#2A54BF] dark:hover:text-[#6E9BF8] border border-[#DCE7F7] dark:border-[#223250] shadow-2xs'
                        }`}
                        title="Open advanced filters"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>Filters</span>
                        {activeFilterCount > 0 && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#2A54BF] text-[9px] font-bold">
                            {activeFilterCount}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Category + view switcher: scrollable eBay-style category pills + List/Map toggle */}
                <div className="flex items-center gap-2 w-full">
                  <div
                    data-no-swipe="true"
                    onTouchStart={handleCategoryTouchStart}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={handleCategoryTouchEnd}
                    className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveCategory('ALL')}
                      aria-pressed={activeCategory === 'ALL'}
                      className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        activeCategory === 'ALL'
                          ? 'bg-white text-[#2A54BF] shadow-xs border border-[#DCE7F7] dark:bg-[#101A2B] dark:text-[#6E9BF8] dark:border-[#223250]'
                          : 'text-[#2E4A68] hover:text-[#0F1B2D] dark:text-[#7F9CC4]'
                      }`}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>All</span>
                      <span className="text-[10px] font-mono opacity-70">{listingsData.length}</span>
                    </button>
                    {LISTING_CATEGORIES.map((catId) => {
                      const meta = MARKETPLACE_CATEGORIES[catId]
                      const count = listingsData.filter((l) => normalizeCategory(l.category) === catId).length
                      const Icon =
                        catId === 'REAL_ESTATE'
                          ? HomeIcon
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
                          onClick={() => setActiveCategory(catId)}
                          aria-pressed={activeCategory === catId}
                          className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            activeCategory === catId
                              ? 'bg-white text-[#2A54BF] shadow-xs border border-[#DCE7F7] dark:bg-[#101A2B] dark:text-[#6E9BF8] dark:border-[#223250]'
                              : 'text-[#2E4A68] hover:text-[#0F1B2D] dark:text-[#7F9CC4]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{meta.shortLabel}</span>
                          <span className="text-[10px] font-mono opacity-70">{count}</span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setView('list')}
                      aria-label="List view"
                      aria-pressed={view === 'list'}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        view === 'list'
                          ? 'bg-white text-[#2A54BF] shadow-xs border border-[#DCE7F7] dark:bg-[#0B1220] dark:text-[#6E9BF8] dark:border-[#223250]'
                          : 'text-[#2E4A68] hover:text-[#0F1B2D] dark:text-[#7F9CC4]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('map')}
                      aria-label="Map view"
                      aria-pressed={view === 'map'}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        view === 'map'
                          ? 'bg-white text-[#2A54BF] shadow-xs border border-[#DCE7F7] dark:bg-[#0B1220] dark:text-[#6E9BF8] dark:border-[#223250]'
                          : 'text-[#2E4A68] hover:text-[#0F1B2D] dark:text-[#7F9CC4]'
                      }`}
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Map</span>
                    </button>
                  </div>
                </div>

                {/* Quick Filters (Property-specific) */}
                {activeCategory === 'REAL_ESTATE' && (
                  <>
                    {/* Collapsible Quick Filters & Lodge Availability Bar */}
                    <div className="pt-1.5 border-t border-[#DCE7F7]/70 dark:border-[#223250]">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs pb-1">
                    {/* Toggle Button for Quick Filters */}
                    <button
                      type="button"
                      onClick={() => setShowQuickFilters((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold text-[#2A54BF] dark:text-[#6E9BF8] hover:bg-[#F6F9FF] dark:hover:bg-[#0B1220] border border-[#DCE7F7]/80 dark:border-[#223250] transition-all cursor-pointer shrink-0 shadow-2xs"
                      title={showQuickFilters ? 'Hide quick filters to save space' : 'Show quick filters'}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Quick Filters</span>
                      {activeQuickFilterCount > 0 && (
                        <span className="flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#3B6FE0] text-white dark:bg-[#7FA8FF] dark:text-[#0B1220] text-[9px] font-extrabold">
                          {activeQuickFilterCount}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          showQuickFilters ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {/* Lodge Status Counts */}
                    <div className="flex items-center gap-2.5 text-[11px] text-[#2E4A68] dark:text-[#7F9CC4] shrink-0">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#3B6FE0] shadow-xs shadow-[#3B6FE0]/40" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.available}</strong> Available
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#3B6FE0] shadow-xs shadow-[#3B6FE0]/40" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.comingSoon}</strong> Soon
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#3B6FE0] shadow-xs shadow-[#3B6FE0]/40" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.inspection}</strong> In Inspection
                      </span>
                      <span className="hidden sm:inline text-slate-400 dark:text-slate-600">Ã‚Â·</span>
                      <span className="shrink-0 hidden sm:inline">
                        <strong className="text-[#0F1B2D] dark:text-white font-bold">{filtered.length}</strong> {filtered.length === 1 ? 'lodge' : 'lodges'}
                      </span>
                    </div>
                  </div>

                  {/* Quick Filter Tag Chips (Collapsible to save space) */}
                  {showQuickFilters && (
                    <div className="no-scrollbar flex items-center justify-between gap-2 pt-2 pb-0.5 border-t border-[#DCE7F7]/50 dark:border-[#223250]/60 overflow-x-auto text-[11px] animate-in fade-in slide-in-from-top-1 duration-150">
                      <div className="flex items-center gap-1.5 shrink-0 py-0.5">
                        <button
                          onClick={() => patchFilters({ verifiedOnly: !filters.verifiedOnly })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.verifiedOnly
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2A54BF]'
                              : 'bg-white text-[#2E4A68] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:border-[#223250]'
                          }`}
                        >
                          Ã°Å¸â€ºÂ¡Ã¯Â¸Â Verified Only
                        </button>
                        <button
                          onClick={() => patchFilters({ fairPriceOnly: !filters.fairPriceOnly })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.fairPriceOnly
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2A54BF]'
                              : 'bg-white text-[#2E4A68] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:border-[#223250]'
                          }`}
                        >
                          Ã¢Å¡â€“Ã¯Â¸Â Fair Price
                        </button>
                        <button
                          onClick={() => patchFilters({ hasBorehole: !filters.hasBorehole })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasBorehole
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2A54BF]'
                              : 'bg-white text-[#2E4A68] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:border-[#223250]'
                          }`}
                        >
                          Ã°Å¸â€™Â§ Borehole Water
                        </button>
                        <button
                          onClick={() => patchFilters({ hasPrepaidMeter: !filters.hasPrepaidMeter })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasPrepaidMeter
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2A54BF]'
                              : 'bg-white text-[#2E4A68] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:border-[#223250]'
                          }`}
                        >
                          Ã¢Å¡Â¡ Prepaid NEPA
                        </button>
                        <button
                          onClick={() => patchFilters({ hasWiFi: !filters.hasWiFi })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasWiFi
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2A54BF]'
                              : 'bg-white text-[#2E4A68] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#0B1220] dark:text-[#7F9CC4] dark:border-[#223250]'
                          }`}
                        >
                          Ã°Å¸â€œÂ¶ WiFi Ready
                        </button>
                      </div>

                      {activeQuickFilterCount > 0 && (
                        <button
                          onClick={() =>
                            patchFilters({
                              verifiedOnly: false,
                              fairPriceOnly: false,
                              hasBorehole: false,
                              hasPrepaidMeter: false,
                              hasWiFi: false,
                            })
                          }
                          className="text-[11px] text-[#2A54BF] dark:text-[#6E9BF8] hover:underline font-semibold shrink-0 cursor-pointer"
                        >
                          Reset quick filters
                        </button>
                      )}
                    </div>
                  )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Workspace Container: Full View (Listings Gallery OR Full Interactive Map) */}
            <div className="flex-1 min-h-0 relative flex overflow-hidden">
              {/* Full Listings Feed View */}
              <div
                className={`flex-1 flex flex-col h-full bg-[#F6F9FF] dark:bg-[#070A12] overflow-hidden transition-all duration-300 ${
                  view === 'list' ? 'flex' : 'hidden'
                }`}
              >
                {/* Scrollable Listings Feed */}
                <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 relative">
                  <div className="max-w-7xl mx-auto space-y-5 pb-20">
                    <MarketplaceShowcase
                      activeCategory={activeCategory}
                      searchQuery={searchQuery}
                      onSelectDepartment={(cat, q) => {
                        setActiveCategory(cat)
                        setSearchQuery(q ?? '')
                      }}
                      onOpenSell={() => {
                        if (!user) {
                          setAuthMode('login')
                          setAuthOpen(true)
                        } else {
                          setListPropertyOpen(true)
                        }
                      }}
                    />

                    <NewUserBanner onOpenGuide={() => setOnboardingOpen(true)} />

                    {/* Mature Feed Header + Inline Sort */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div>
                        <h2 className="text-sm sm:text-base font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] tracking-tight">
                          {activeCategory === 'ALL'
                            ? 'Latest Marketplace Listings'
                            : `${getCategoryMeta(activeCategory).label}`}
                        </h2>
                        <p className="text-[11px] text-[#2E4A68] dark:text-[#7F9CC4]">
                          {filtered.length} verified {filtered.length === 1 ? 'listing' : 'listings'} available
                          {searchQuery ? ` for “${searchQuery}”` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label="Sort listings"
                          value={filters.sort}
                          onChange={(e) => patchFilters({ sort: e.target.value })}
                          className="h-8 rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#0B1220] px-2.5 text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] focus:outline-none cursor-pointer"
                        >
                          <option value="newest">Sort: Newest</option>
                          <option value="price_asc">Price: Low to High</option>
                          <option value="price_desc">Price: High to Low</option>
                        </select>
                      </div>
                    </div>

                    {filtered.length === 0 ? (
                      <EmptyState
                        onReset={resetFilters}
                        category={activeCategory}
                        otherCategoryCount={
                          activeCategory === 'ALL'
                            ? 0
                            : listingsData.filter((l) => normalizeCategory(l.category) !== activeCategory).length
                        }
                        onSwitchCategory={() => {
                          setActiveCategory('ALL')
                          resetFilters()
                        }}
                      />
                    ) : (
                      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4">
                        {filtered.map((l) => (
                          <ListingCard
                            key={l.id}
                            listing={l}
                            selected={selectedId === l.id}
                            onSelect={openListing}
                            isSaved={savedListingIds.includes(l.id)}
                            onToggleSave={toggleSaveListing}
                          />
                        ))}
                      </div>
                    )}

                    {/* Mature Storefront Footer */}
                    <footer className="mt-8 rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#0B1220] p-5 sm:p-6 text-xs text-[#2E4A68] dark:text-[#7F9CC4]">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <div>
                          <h4 className="font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] mb-1.5">
                            Mapstar Marketplace
                          </h4>
                          <p className="leading-relaxed">
                            Nigeria&apos;s trusted marketplace for verified properties, live vehicle auctions, electronics, fashion, and everyday essentials.
                          </p>
                        </div>
                        <div>
                          <h4 className="font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] mb-1.5">
                            Popular Departments
                          </h4>
                          <div className="flex flex-wrap gap-1.5">
                            {LISTING_CATEGORIES.map((catId) => (
                              <button
                                key={catId}
                                type="button"
                                onClick={() => {
                                  setActiveCategory(catId)
                                  setSearchQuery('')
                                }}
                                className="px-2 py-1 rounded-lg bg-[#F6F9FF] dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] hover:text-[#2A54BF] text-[11px] font-semibold cursor-pointer transition"
                              >
                                {MARKETPLACE_CATEGORIES[catId].shortLabel}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <h4 className="font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] mb-1.5">
                            Cities Covered
                          </h4>
                          <p className="leading-relaxed">
                            Lagos · Abuja · Owerri · Enugu · Port Harcourt · Ibadan · Kano · Benin · Uyo &amp; all 36 States.
                          </p>
                        </div>
                      </div>
                    </footer>
                  </div>
                </div>
              </div>

              {/* Full Interactive Map View */}
              <div
                className={`flex-1 h-full w-full relative overflow-hidden transition-all duration-300 min-h-0 ${
                  view === 'map' ? 'block' : 'hidden'
                }`}
              >
                {mapMounted && (
                  <MapView
                    listings={filtered}
                    selectedId={selectedId}
                    onSelect={openListing}
                    center={mapCenter}
                    zoom={13}
                    onResetFilters={resetFilters}
                    isVisible={view === 'map'}
                  />
                )}

                {/* Floating Action Pill to Switch to List */}
                <div className="absolute top-14 sm:top-14 right-3 z-20 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => setView('list')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#0B1220]/95 hover:bg-[#F6F9FF] dark:hover:bg-[#101A2B] text-[#2A54BF] dark:text-[#EAF2FF] text-xs font-bold shadow-md border border-[#DCE7F7] dark:border-[#223250] hover:scale-105 active:scale-95 transition-all cursor-pointer backdrop-blur-md"
                    title="Switch to Listings Feed"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-[#2A54BF] dark:text-[#6E9BF8]" />
                    <span>View List ({filtered.length})</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
            </div>
          ))}
        </div>
      </main>

      {/* =========================================================================
          FLOATING SAVE LABEL-LIKE ICON ON BOTTOM LEFT IN 'listings' TAB
         ========================================================================= */}
      {bottomTab === 'listings' && (
        <div className="fixed bottom-20 sm:bottom-22 left-3 sm:left-6 z-40 pointer-events-auto animate-in fade-in duration-200">
          <button
            type="button"
            onClick={() => setSavedSheetOpen(true)}
            className="group flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/95 dark:bg-[#0B1220]/95 hover:bg-[#F6F9FF] dark:hover:bg-[#101A2B] text-[#2A54BF] dark:text-[#EAF2FF] text-xs font-bold shadow-xl border border-[#DCE7F7] dark:border-[#223250] hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer backdrop-blur-md shadow-[#3B6FE0]/20 ring-1 ring-[#3B6FE0]/20"
            title="View saved listings"
          >
            <div className="relative">
              <Bookmark className={`h-4 w-4 ${savedCount > 0 ? 'fill-[#3B6FE0] text-[#2A54BF] dark:fill-[#7FA8FF] dark:text-[#6E9BF8]' : 'text-[#2A54BF] dark:text-[#6E9BF8]'} transition-transform group-hover:scale-110`} />
              {savedCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#3B6FE0] dark:bg-[#2A54BF] text-white text-[8px] font-bold ring-1 ring-white dark:ring-[#0B1220]">
                  {savedCount}
                </span>
              )}
            </div>
            <span className="font-extrabold tracking-tight">Saved</span>
            {savedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#EAF0FE] dark:bg-[#16233A] text-[#2A54BF] dark:text-[#6E9BF8] text-[10px] font-bold">
                {savedCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* =========================================================================
          BOTTOM LAYER: Persistent Bottom Navigation Bar
          (Listings Ã‚Â· Socials Ã‚Â· [Post Listing (+) if Admin or Approved] Ã‚Â· [Star Power if Admin] Ã‚Â· Me Ã‚Â· Settings)
         ========================================================================= */}
      <BottomNavigation
        currentTab={bottomTab}
        onTabChange={handleTabChange}
        onPostListing={() => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
          } else if (canPostListings) {
            setListPropertyOpen(true)
          } else {
            handleTabChange('me')
            toast.info('Post Listing unlocks once your agent/landlord application is approved. Apply in Me.')
          }
        }}
        isLoggedIn={Boolean(user)}
        isAdmin={user?.role === 'ADMIN'}
        canPost={canPostListings}
      />

      {/* Drawers & Dialogs */}
      <FilterPanel
        open={filterOpen}
        onOpenChange={setFilterOpen}
        filters={filters}
        onChange={patchFilters}
        onReset={resetFilters}
        category={activeCategory}
        cities={availableCities}
        conditions={availableConditions}
      />
      <ListingDetail
        listing={selected}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        fees={computedFees}
        currentUser={user}
        onRequireAuth={() => {
          setAuthMode('login')
          setAuthOpen(true)
          toast.info('Please sign in to place a bid.')
        }}
        onBidPlaced={(listingId, annualRent, details) => {
          setListingsData((prev) =>
            prev.map((l) => (l.id === listingId ? { ...l, annualRent, details } : l))
          )
        }}
        isSaved={selected ? savedListingIds.includes(selected.id) : false}
        onToggleSave={toggleSaveListing}
        onMessageSeller={(listing) => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
            toast.info('Please sign in to message the seller or agent.')
            return
          }
          if (!listing.sellerId) {
            toast.error('Seller contact information is unavailable for this listing.')
            return
          }
          if (listing.sellerId === user.id) {
            toast.info('This is your own listing.')
            return
          }
          setDetailOpen(false)
          setPendingDirectMessage({
            targetUserId: listing.sellerId,
            targetName: listing.sellerName || (normalizeCategory(listing.category) === 'REAL_ESTATE' ? 'Property Agent' : 'Seller'),
            targetRole: (listing.sellerRole as any) || (normalizeCategory(listing.category) === 'REAL_ESTATE' ? 'AGENT' : 'MEMBER'),
            listing,
          })
          setBottomTab('chat')
        }}
        onViewSellerProfile={(listing) => {
          if (!listing.sellerId) return
          setSellerProfileUser({
            id: listing.sellerId,
            fullName: listing.sellerName || (normalizeCategory(listing.category) === 'REAL_ESTATE' ? 'Property Agent' : 'Seller'),
            role: listing.sellerRole || (normalizeCategory(listing.category) === 'REAL_ESTATE' ? 'AGENT' : 'MEMBER'),
          })
          setSellerProfileOpen(true)
        }}
        onStartDeal={async (listing) => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
            toast.info('Please sign in to start a deal.')
            return
          }
          if (listing.sellerId === user.id) {
            toast.info('You cannot start a deal on your own listing.')
            return
          }
          try {
            const res = await fetch('/api/deals', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'CREATE', listingId: listing.id }),
            })
            const data = await res.json()
            if (!res.ok) {
              toast.error(data.error || 'Could not start deal')
              return
            }
            toast.success(
              data.existing
                ? 'You already have an active deal for this listing. View it in Me Ã¢â€ â€™ My Deals.'
                : 'Deal initiated! Track progress and submit a review after completion in Me Ã¢â€ â€™ My Deals.'
            )
            setDetailOpen(false)
            setBottomTab('me')
          } catch {
            toast.error('Network error while starting deal')
          }
        }}
      />
      <UserProfileDialog
        open={sellerProfileOpen}
        onOpenChange={setSellerProfileOpen}
        profileUser={sellerProfileUser}
        currentUser={user}
        onOpenAuth={(mode) => {
          setAuthMode(mode || 'login')
          setAuthOpen(true)
        }}
        onStartDM={(targetUser) => {
          if (!selected) return
          setSellerProfileOpen(false)
          setDetailOpen(false)
          setPendingDirectMessage({
            targetUserId: targetUser.id,
            targetName: targetUser.fullName,
            targetRole: (targetUser.role as any) || 'MEMBER',
            listing: selected,
          })
          setBottomTab('chat')
        }}
      />
      <SavedListingsSheet
        open={savedSheetOpen}
        onOpenChange={setSavedSheetOpen}
        savedEntries={savedEntries}
        onSelectListing={(id) => {
          setSavedSheetOpen(false)
          openListing(id)
        }}
        onRemoveSaved={toggleSaveListing}
        onClearAll={clearAllSaved}
      />
      <LoginSignupDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        defaultMode={authMode}
        onAuthed={(u) => updateUser(u)}
      />
      <ListPropertyDialog
        open={listPropertyOpen}
        onOpenChange={setListPropertyOpen}
        user={user}
        onListingCreated={handleListingCreated}
      />
      <WelcomeOnboardingModal
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onSelectCity={(city) => setActiveCity(city)}
      />

      {/* Global In-App Voice Calling Overlay - Active across all tabs for instant call signaling (Feature 5) */}
      <CallOverlay
        user={user}
        activeCallTarget={activeCallTarget}
        onCallClosed={handleCallClosed}
      />

      {/* Global Push & System Notification Manager - Delivers phone screen alerts across app & background (Feature 4) */}
      <NotificationManager
        user={user}
        onNavigateConversation={(channelId, tab) => {
          setBottomTab('chat')
        }}
      />
    </div>
  )
}

function EmptyState({
  onReset,
  category = 'ALL',
  otherCategoryCount,
  onSwitchCategory,
}: {
  onReset: () => void
  category?: string
  otherCategoryCount?: number
  onSwitchCategory?: () => void
}) {
  const isAll = category === 'ALL'
  const categoryLabel = isAll ? 'listings' : getCategoryMeta(category).pluralLabel
  return (
    <div className="text-center py-16 px-4 rounded-2xl bg-white dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] shadow-sm my-4 max-w-md mx-auto">
      <div className="mx-auto h-12 w-12 rounded-full bg-[#EAF0FE] dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center mb-3">
        <Search className="h-5 w-5 text-[#2A54BF] dark:text-[#6E9BF8]" />
      </div>
      <h3 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
        No {categoryLabel} match your filters
      </h3>
      <p className="text-xs text-[#2E4A68] dark:text-[#7F9CC4] mt-1.5 mb-5 max-w-xs mx-auto">
        {(otherCategoryCount ?? 0) > 0
          ? `There ${otherCategoryCount === 1 ? 'is' : 'are'} ${otherCategoryCount} other marketplace ${otherCategoryCount === 1 ? 'listing' : 'listings'} available right now.`
          : 'Try adjusting your budget range, changing the city, or removing filter restrictions.'}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {(otherCategoryCount ?? 0) > 0 && onSwitchCategory && (
          <Button
            size="sm"
            onClick={onSwitchCategory}
            className="bg-white hover:bg-[#F6F9FF] dark:bg-[#16233A] dark:hover:bg-[#101A2B] text-[#2A54BF] dark:text-[#6E9BF8] border border-[#DCE7F7] dark:border-[#223250] font-semibold text-xs px-4 h-9 cursor-pointer"
          >
            Browse all {otherCategoryCount} listings
          </Button>
        )}
        <Button
          size="sm"
          onClick={onReset}
          className="bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2A54BF] dark:hover:bg-[#2E5CCB] text-white font-semibold text-xs px-4 h-9 shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
        >
          Reset all filters
        </Button>
      </div>
    </div>
  )
}
