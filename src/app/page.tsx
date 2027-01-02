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
import SmartSearchPlaceholder from '@/components/mapstar/smart-search-placeholder'
import LoginSignupDialog, { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import BottomNavigation, { NavTab } from '@/components/mapstar/bottom-navigation'
import type { PendingDirectMessage } from '@/components/mapstar/chat-view'
import type { CallTarget } from '@/components/mapstar/call-overlay'
import { initNativeCalling, isNativePlatform, clearNativeDeviceToken } from '@/lib/native-calls'
import { subscribeUserToPush } from '@/lib/notifications'
import { GLOBAL_REFRESH_EVENT } from '@/components/mapstar/invisible-auto-refresh'
import { useBackNavigation, getActiveBackStackDepth } from '@/hooks/use-back-navigation'
import Mapstar3DIcon from '@/components/mapstar/mapstar-3d-icon'
import MapstarWordmark from '@/components/mapstar/mapstar-wordmark'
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
import MapstarLoader from '@/components/mapstar/mapstar-loader'

const ChatView = dynamic(() => import('@/components/mapstar/chat-view'), {
  ssr: false,
  loading: () => <MapstarLoader label="Loading Socials…" />,
})
const MeView = dynamic(() => import('@/components/mapstar/me-view'), {
  ssr: false,
  loading: () => <MapstarLoader label="Loading Profile & Wallet…" />,
})
const StarPowerView = dynamic(() => import('@/components/mapstar/star-power-view'), {
  ssr: false,
  loading: () => <MapstarLoader label="Loading Star Power…" />,
})
const SettingsView = dynamic(() => import('@/components/mapstar/settings-view'), {
  ssr: false,
  loading: () => <MapstarLoader label="Loading Settings…" />,
})
const CallOverlay = dynamic(() => import('@/components/mapstar/call-overlay'), { ssr: false })
const ListPropertyDialog = dynamic(() => import('@/components/mapstar/list-property-dialog'), { ssr: false })
const NotificationManager = dynamic(() => import('@/components/mapstar/notification-manager'), { ssr: false })

// Interactive Google Maps & Turn-by-Turn Directions Component
const MapView = dynamic(() => import('@/components/mapstar/map-view'), {
  ssr: false,
  loading: () => <MapstarLoader label="Loading Map Navigation…" />,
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
  const [searchFocused, setSearchFocused] = useState(false)
  const [smartPreview, setSmartPreview] = useState<any | null>(null)
  const [smartResults, setSmartResults] = useState<MockListing[] | null>(null)
  const [smartInterpretation, setSmartInterpretation] = useState<any | null>(null)
  const [smartLoading, setSmartLoading] = useState(false)
  const [smartError, setSmartError] = useState<string | null>(null)
  const [smartEmptyMessage, setSmartEmptyMessage] = useState<string | null>(null)
  const [smartClarification, setSmartClarification] = useState<any | null>(null)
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



  // Bottom Layer Navigation state
  const [bottomTab, setBottomTab] = useState<NavTab>('listings')
  const [unreadChatCount, setUnreadChatCount] = useState(0)
  const [activeChatChannelId, setActiveChatChannelId] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.id) {
      setUnreadChatCount(0)
      return
    }
    let cancelled = false
    let inFlight = false
    const loadUnread = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const [dmRes, grpRes] = await Promise.all([
          fetch(`/api/chat?action=my-dms&userId=${encodeURIComponent(user.id)}`, { cache: 'no-store' }),
          fetch('/api/groups', { cache: 'no-store' }).catch(() => null),
        ])
        if (cancelled) return
        let total = 0
        if (dmRes.ok) {
          const dmData = await dmRes.json().catch(() => ({}))
          if (Array.isArray(dmData?.dms)) {
            total += dmData.dms.reduce(
              (sum: number, d: any) => sum + (typeof d.unreadCount === 'number' ? d.unreadCount : d.unread ? 1 : 0),
              0
            )
          }
        }
        if (grpRes?.ok) {
          const grpData = await grpRes.json().catch(() => ({}))
          if (Array.isArray(grpData?.groups)) {
            total += grpData.groups.reduce((sum: number, g: any) => sum + Number(g.unreadCount || 0), 0)
          }
        }
        if (!cancelled) setUnreadChatCount((prev) => (prev === total ? prev : total))
      } catch {} finally {
        inFlight = false
      }
    }

    const onUnreadChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ unreadCount?: number }>).detail
      if (typeof detail?.unreadCount === 'number') {
        setUnreadChatCount(detail.unreadCount)
      }
    }
    const onUnreadRefresh = () => {
      if (document.visibilityState === 'visible') loadUnread()
    }
    window.addEventListener('mapstar:unread-changed', onUnreadChanged)
    window.addEventListener('mapstar:unread-refresh', onUnreadRefresh)
    window.addEventListener(GLOBAL_REFRESH_EVENT, onUnreadRefresh)
    loadUnread()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadUnread()
    }, 30000)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('mapstar:unread-changed', onUnreadChanged)
      window.removeEventListener('mapstar:unread-refresh', onUnreadRefresh)
      window.removeEventListener(GLOBAL_REFRESH_EVENT, onUnreadRefresh)
    }
  }, [user?.id])

  // In-app voice calling state (Feature 5)
  const [activeCallTarget, setActiveCallTarget] = useState<CallTarget | null>(null)
  const handleCallClosed = useCallback(() => setActiveCallTarget(null), [])

  // Direct messaging from listing detail -> ChatView
  const [pendingDirectMessage, setPendingDirectMessage] = useState<PendingDirectMessage | null>(null)
  const [sellerProfileOpen, setSellerProfileOpen] = useState(false)
  const [sellerProfileUser, setSellerProfileUser] = useState<UserProfileData | null>(null)
  const [chatTabVisited, setChatTabVisited] = useState(false)

  useEffect(() => {
    if (bottomTab === 'chat') {
      setChatTabVisited(true)
    }
  }, [bottomTab])

  // Preload Socials & Group Chat chunks shortly after initial render so opening them is instant
  useEffect(() => {
    const timer = setTimeout(() => {
      void import('@/components/mapstar/chat-view')
      void import('@/components/mapstar/group-chat-workspace')
    }, 400)
    return () => clearTimeout(timer)
  }, [])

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

  // Post Listing button access: administrators and anyone approved to list
  // in at least one category (per-category approvals from /api/auth/me,
  // with legacy agent/canSellCars grants expanded server-side).
  const canPostListings = Boolean(
    user &&
      (!user.status || user.status === 'ACTIVE') &&
      (user.role === 'ADMIN' ||
        user.agentApprovalStatus === 'APPROVED' ||
        ((user as any).approvedCategories?.length ?? 0) > 0),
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
    const ensureHomeAnchor = () => {
      try {
        const params = new URLSearchParams(window.location.search)
        if (
          window.location.pathname === '/' &&
          !params.has('tab') &&
          getActiveBackStackDepth() === 0 &&
          !window.history.state?.mapstarHomeAnchor
        ) {
          window.history.pushState({ mapstarHomeAnchor: true }, '', window.location.href)
        }
      } catch {}
    }

    function readTabFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search)
        const tabParam = params.get('tab') as NavTab | null
        if (tabParam && ['listings', 'chat', 'me', 'settings', 'star_power'].includes(tabParam)) {
          setBottomTab(tabParam)
        } else {
          setBottomTab('listings')
          ensureHomeAnchor()
        }
      } catch {}
    }

    ensureHomeAnchor()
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
      if (url.toString() !== window.location.href) {
        window.history.pushState({ mapstarTab: tab }, '', url.toString())
      }
    } catch {}
  }

  // Phone/browser back button support for every modal, sheet, and view layer
  const closeDetail = useCallback(() => setDetailOpen(false), [])
  const closeFilter = useCallback(() => setFilterOpen(false), [])
  const closeSavedSheet = useCallback(() => setSavedSheetOpen(false), [])
  const closeListProperty = useCallback(() => setListPropertyOpen(false), [])
  const closeAuth = useCallback(() => setAuthOpen(false), [])
  const closeSellerProfile = useCallback(() => setSellerProfileOpen(false), [])
  const exitMapView = useCallback(() => setView('list'), [])

  useBackNavigation(detailOpen, closeDetail)
  useBackNavigation(filterOpen, closeFilter)
  useBackNavigation(savedSheetOpen, closeSavedSheet)
  useBackNavigation(listPropertyOpen, closeListProperty)
  useBackNavigation(authOpen, closeAuth)
  useBackNavigation(sellerProfileOpen, closeSellerProfile)
  useBackNavigation(view === 'map', exitMapView)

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
      .then((d) =>
        setFees({
          ...d.config,
          providerFeeRates: d.providerFeeRates,
          mapstarFeeRates: d.mapstarFeeRates,
        })
      )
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
        } else {
          // No valid session server-side (e.g. secret rotated): drop the
          // cached user so the UI doesn't keep acting logged-in.
          try {
            localStorage.removeItem('mapstar_user')
          } catch {}
          setUser(null)
        }
      })
      .catch(() => {})
  }, [])

  // Subscribe to the 1s invisible global refresh button so listings, auth/user,
  // and fees stay responsive to database changes without UI flicker.
  const lastListingsDigestRef = useRef<string>('')
  const lastUserDigestRef = useRef<string>('')
  const lastFeesDigestRef = useRef<string>('')
  const globalRefreshInFlightRef = useRef<{ listings: boolean; auth: boolean; fees: boolean }>({
    listings: false,
    auth: false,
    fees: false,
  })

  useEffect(() => {
    let cancelled = false

    const refreshListings = async () => {
      if (globalRefreshInFlightRef.current.listings) return
      globalRefreshInFlightRef.current.listings = true
      try {
        const res = await fetch('/api/listings', { cache: 'no-store' })
        if (!res.ok || cancelled) return
        const d = await res.json()
        if (!d.listings || !Array.isArray(d.listings) || cancelled) return
        const digest = JSON.stringify(d.listings)
        if (digest !== lastListingsDigestRef.current) {
          lastListingsDigestRef.current = digest
          setListingsData(d.listings)
          setListingsLoadSucceeded(true)
          const liveIds = new Set<string>((d.listings as MockListing[]).map((l) => l.id))
          setSavedStored((prev) => {
            const next = prev.filter((s) => liveIds.has(s.id))
            if (next.length === prev.length) return prev
            persistStoredSaved(next, user?.id ?? null)
            return next
          })
        }
      } catch {
      } finally {
        globalRefreshInFlightRef.current.listings = false
      }
    }

    const refreshAuth = async () => {
      if (globalRefreshInFlightRef.current.auth) return
      globalRefreshInFlightRef.current.auth = true
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' })
        if (!res.ok || cancelled) return
        const d = await res.json()
        if (cancelled) return
        const digest = JSON.stringify(d.user ?? null)
        if (digest !== lastUserDigestRef.current) {
          lastUserDigestRef.current = digest
          if (d.user) {
            setUser(d.user)
            try {
              localStorage.setItem('mapstar_user', JSON.stringify(d.user))
            } catch {}
          } else {
            try {
              localStorage.removeItem('mapstar_user')
            } catch {}
            setUser(null)
          }
        }
      } catch {
      } finally {
        globalRefreshInFlightRef.current.auth = false
      }
    }

    const refreshFees = async () => {
      if (globalRefreshInFlightRef.current.fees) return
      globalRefreshInFlightRef.current.fees = true
      try {
        const res = await fetch('/api/fees', { cache: 'no-store' })
        if (!res.ok || cancelled) return
        const d = await res.json()
        if (cancelled) return
        const nextFees = {
          ...d.config,
          providerFeeRates: d.providerFeeRates,
          mapstarFeeRates: d.mapstarFeeRates,
        }
        const digest = JSON.stringify(nextFees)
        if (digest !== lastFeesDigestRef.current) {
          lastFeesDigestRef.current = digest
          setFees(nextFees)
        }
      } catch {
      } finally {
        globalRefreshInFlightRef.current.fees = false
      }
    }

    const onGlobalRefresh = () => {
      if (document.visibilityState !== 'visible') return
      void refreshListings()
      void refreshAuth()
      void refreshFees()
    }

    window.addEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
    return () => {
      cancelled = true
      window.removeEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
    }
  }, [user?.id])

  // Native (Capacitor) calling bridges: push registration + incoming-call events.
  useEffect(() => {
    if (user?.id) {
      initNativeCalling(user.id).catch(() => {})
    }
  }, [user?.id])

  // Web push: if notifications are granted, (re)subscribe this browser so
  // calls/messages ring even with the app closed. Native shells register FCM
  // tokens instead (handled by initNativeCalling above). Re-checked when the
  // app regains focus/visibility and when the notifications permission flips
  // (user grants it in a banner/dialog after login) — subscribing is
  // idempotent server-side, so an occasional extra pass is harmless.
  useEffect(() => {
    if (!user?.id || isNativePlatform()) return
    const uid = user.id
    let lastAttempt = 0
    const attempt = (force = false) => {
      const now = Date.now()
      if (!force && now - lastAttempt < 60000) return
      lastAttempt = now
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        subscribeUserToPush(uid).catch(() => {})
      }
    }
    attempt(true)
    const onVisible = () => {
      if (document.visibilityState === 'visible') attempt()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    let notifPermStatus: PermissionStatus | null = null
    const onPermChange = () => attempt()
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          notifPermStatus = status
          status.addEventListener('change', onPermChange)
        })
        .catch(() => {})
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      notifPermStatus?.removeEventListener('change', onPermChange)
    }
  }, [user?.id])

  // Deep-link from permission-denied toasts into Device & Hardware Controls.
  useEffect(() => {
    const goToSettings = () => handleTabChange('settings')
    window.addEventListener('mapstar-open-settings', goToSettings)
    return () => window.removeEventListener('mapstar-open-settings', goToSettings)
  }, [])

  // Session-expired (401) from chat/polling: clear the stale cached user and
  // bounce to login once, instead of looping raw 401 toasts on other devices
  // whose cookies predate a secret rotation.
  useEffect(() => {
    const onExpired = () => {
      let hadSession = false
      try {
        hadSession = !!localStorage.getItem('mapstar_user')
      } catch {}
      updateUser(null)
      if (!hadSession) return
      setAuthMode('login')
      setAuthOpen(true)
      toast.info('Your session has expired. Please sign in again.')
    }
    window.addEventListener('mapstar-session-expired', onExpired)
    return () => window.removeEventListener('mapstar-session-expired', onExpired)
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
      // Also purge locally cached API responses so the next account on this
      // device never sees the previous account's cached (socials/chat) data.
      try {
        if ('caches' in window) {
          caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys
                  .filter((k) => k.startsWith('mapstar-api'))
                  .map((k) => caches.delete(k).catch(() => {}))
              )
            )
            .catch(() => {})
        }
      } catch {}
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
      clearNativeDeviceToken()
      updateUser(null)
    }
  }

  function handleListingCreated(rawListing: MockListing, updatedUser?: AuthedUser) {
    // POST /api/listings returns the raw DB row (photoUrlsJson string and
    // title/city/state/area inside `details`), not the catalog-mapped
    // shape. Normalize it so the tile/detail opened immediately shows the
    // uploaded photo/video instead of the dark placeholder.
    const raw: any = rawListing || {}
    let photos: string[] = []
    if (Array.isArray(raw.photoUrls) && raw.photoUrls.length > 0) {
      photos = raw.photoUrls
    } else if (typeof raw.photoUrlsJson === 'string') {
      try {
        const parsed = JSON.parse(raw.photoUrlsJson)
        if (Array.isArray(parsed)) photos = parsed
      } catch {}
    } else if (Array.isArray(raw.photos)) {
      photos = raw.photos
    }
    const details =
      raw.details && typeof raw.details === 'object' ? raw.details : {}
    const category = normalizeCategory(raw.category)
    const title =
      raw.title ||
      details.title ||
      (category === 'CARS'
        ? `${details.year || ''} ${details.make || ''} ${details.model || ''}`.trim() ||
          'Vehicle Listing'
        : 'Listing')
    const city = raw.city || details.city || 'Lagos'
    const state = raw.state || details.state || city
    const area = raw.area || details.area || city
    const normalized = {
      ...raw,
      category,
      title,
      description: raw.description || details.description || '',
      city,
      state,
      area,
      address: raw.address || details.address || `${area}, ${city}`,
      latitude: raw.latitude ?? details.latitude ?? 0,
      longitude: raw.longitude ?? details.longitude ?? 0,
      annualRent: raw.annualRent ?? raw.price ?? details.price ?? 0,
      photoUrls: photos,
      photoCount: photos.length || raw.photoCount || 0,
      videoUrl: raw.videoUrl || undefined,
    } as MockListing
    setListingsData((prev) => [normalized, ...prev.filter((l) => l.id !== normalized.id)])
    if (updatedUser) {
      updateUser(updatedUser)
    }
    openListing(normalized.id)
    // Silent catalog refresh so details/coordinates match the server mapping.
    fetch('/api/listings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.listings)) setListingsData(d.listings)
      })
      .catch(() => {})
  }

  // Filtered listings
  const filtered = useMemo(() => {
    if (smartResults !== null) {
      return smartResults
    }
    let r = listingsData.filter((l) => {
      if (activeCategory !== 'ALL' && normalizeCategory(l.category) !== activeCategory) return false
      if (activeCity && l.city !== activeCity) return false
      if (filters.city && l.city !== filters.city && l.state !== filters.city) return false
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
  }, [listingsData, filters, activeCity, searchQuery, activeCategory, smartResults])

  // Debounced live interpretation preview while typing (does NOT execute search)
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 2) {
      setSmartPreview(null)
      return
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/search/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        })
        if (res.ok) {
          const data = await res.json()
          if (data.ok) setSmartPreview(data.interpretation)
        }
      } catch {}
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  async function executeSmartSearch(overrideInterpretation?: any) {
    const q = searchQuery.trim()
    if (q.length < 2 && !overrideInterpretation) {
      setSmartResults(null)
      setSmartInterpretation(null)
      setSmartEmptyMessage(null)
      setSmartError(null)
      setSmartClarification(null)
      return
    }
    setSmartLoading(true)
    setSmartError(null)
    setSmartEmptyMessage(null)
    try {
      const interpToUse = overrideInterpretation || smartPreview
      if (!overrideInterpretation && interpToUse?.confidenceLevel === 'LOW' && interpToUse?.ambiguities?.length > 0) {
        setSmartClarification(interpToUse)
        setSmartLoading(false)
        return
      }
      setSmartClarification(null)
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          interpretation: overrideInterpretation || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        setSmartError(data.error || 'Search failed. Please try again.')
        return
      }
      setSmartInterpretation(data.interpretation)
      setSmartResults(data.listings || [])
      if ((data.listings || []).length === 0) {
        setSmartEmptyMessage(
          data.emptyMessage ||
            "Sorry, we couldn't find any listings matching your search right now. Please try again later."
        )
      }
    } catch {
      setSmartError('Network error while searching. Please check your connection and try again.')
    } finally {
      setSmartLoading(false)
    }
  }

  function clearSmartSearch() {
    setSearchQuery('')
    setSmartPreview(null)
    setSmartResults(null)
    setSmartInterpretation(null)
    setSmartEmptyMessage(null)
    setSmartError(null)
    setSmartClarification(null)
  }

  // Condition options derived from loaded listings, adapted to the selected
  // category (All = every non-house condition; a specific category = its own).
  const availableConditions = useMemo(() => {
    const pool = listingsData.filter((l) => {
      const cat = normalizeCategory(l.category)
      return activeCategory === 'ALL' ? cat !== 'REAL_ESTATE' : cat === activeCategory && cat !== 'REAL_ESTATE'
    })
    return [...new Set(pool.map((l) => String(l.details?.condition || l.propertyType || '')).filter(Boolean))].sort()
  }, [listingsData, activeCategory])

  const selected = useMemo(
    () => filtered.find((l) => l.id === selectedId) ?? listingsData.find((l) => l.id === selectedId) ?? null,
    [selectedId, filtered, listingsData]
  )

  // Computed fees for the selected listing
  const computedFees = useMemo(() => {
    if (!selected || !fees) return null
    const successFee = Math.round((selected.annualRent * fees.successFeePercent) / 100)
    const stampDuty = Math.round((selected.annualRent * fees.stampDutyPercent) / 100)
    const subtotal =
      selected.annualRent + selected.cautionFee + stampDuty + fees.memberServiceFeeNaira + fees.agreementFeeNaira
    const feeForAmount = (rate: any, base: number) => {
      if (!rate) return 0
      const percent = Number(rate.percent) || 0
      const fixed = Math.round(Number(rate.fixedNaira) || 0)
      const cap = Number(rate.capNaira) || 0
      const v = Math.round((base * percent) / 100) + fixed
      return cap > 0 ? Math.min(v, cap) : v
    }
    const providerProcessingFee = feeForAmount((fees as any).providerFeeRates?.FLUTTERWAVE, subtotal)
    const mapstarTransactionFee = feeForAmount((fees as any).mapstarFeeRates?.FLUTTERWAVE, subtotal)
    return {
      successFee,
      stampDuty,
      memberServiceFee: fees.memberServiceFeeNaira,
      agreementFee: fees.agreementFeeNaira,
      providerProcessingFee,
      mapstarTransactionFee,
      totalMemberPays: subtotal + providerProcessingFee + mapstarTransactionFee,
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

  const currentTabIndex = Math.max(0, swipeableTabs.indexOf(bottomTab))

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="flex flex-col h-screen h-[100dvh] max-h-[100dvh] bg-[#EEF3FB] dark:bg-[#070B14] text-[#0F1E3D] dark:text-[#EAF2FF] overflow-hidden transition-colors duration-200"
    >
      {/* =========================================================================
          TOP NAVY HERO HEADER (Mapstar PRO)
         ========================================================================= */}
      <header data-no-swipe="true" className="mapstar-app-header relative shrink-0 overflow-hidden bg-gradient-to-br from-[#071636] via-[#0D2352] to-[#16346E] text-white z-20 shadow-md [padding-top:env(safe-area-inset-top)]">
        {/* Subtle atmospheric lighting & architectural depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_25%,rgba(212,175,55,0.22),transparent_55%),radial-gradient(ellipse_at_20%_80%,rgba(59,111,224,0.28),transparent_60%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-1/2 opacity-20 bg-[linear-gradient(135deg,transparent_25%,rgba(255,255,255,0.12)_25%,rgba(255,255,255,0.12)_26%,transparent_26%,transparent_50%,rgba(255,255,255,0.08)_50%,rgba(255,255,255,0.08)_51%,transparent_51%)]"
        />

        <div
          className={`relative max-w-4xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3 ${
            bottomTab === 'listings' ? 'py-7 sm:py-9' : 'py-3.5'
          }`}
        >
          {/* Brand Logo + Mapstar PRO (decorative — does not navigate on tap) */}
          <div className="flex items-center gap-3 select-none">
            <Mapstar3DIcon className="h-12 w-12 sm:h-13 sm:w-13 shrink-0" depth={8} />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <MapstarWordmark fontSize={29} className="h-9 w-auto sm:h-10 drop-shadow-[0_1px_0_rgba(3,10,26,0.35)]" />
                <span className="inline-flex items-center rounded-full bg-gradient-to-b from-[#FFE27A] via-[#FFC93C] to-[#EFA500] px-3 py-1 text-[11px] font-black italic tracking-[0.08em] text-[#0B1A36] shadow-[0_2px_6px_rgba(0,0,0,0.25)]">
                  PRO
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="h-[2px] w-5 sm:w-7 rounded-full bg-gradient-to-r from-[#C9A227]/0 to-[#C9A227]" />
                <p className="text-[11px] sm:text-[12px] text-blue-100/90 font-medium italic truncate">
                  Buy, Sell &amp; Discover on Mapstar
                </p>
                <span className="h-[2px] w-5 sm:w-7 rounded-full bg-gradient-to-l from-[#C9A227]/0 to-[#C9A227]" />
              </div>
            </div>
          </div>

        </div>
      </header>

      {/* Main Content Area: WhatsApp-style Sliding Carousel Track */}
      <main className="flex-1 min-h-0 relative flex flex-col overflow-hidden pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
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
              {tab === 'chat' && (bottomTab === 'chat' || chatTabVisited) && (
                <ChatView
                  user={user}
                  active={bottomTab === 'chat'}
                  onOpenAuth={(mode) => {
                    setAuthMode(mode || 'login')
                    setAuthOpen(true)
                  }}
                  onOpenListingDetail={openListing}
                  onStartVoiceCall={(target) => setActiveCallTarget(target)}
                  pendingDirectMessage={pendingDirectMessage}
                  onConsumePendingDirectMessage={() => setPendingDirectMessage(null)}
                  onActiveChannelChange={setActiveChatChannelId}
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
                />
              )}

              {/* TAB: Administrator Star Power Space */}
              {tab === 'star_power' && bottomTab === 'star_power' && (
                <StarPowerView
                  user={user}
                  onOpenListingDetail={openListing}
                  onOpenSellerChat={(target) => {
                    try {
                      localStorage.setItem(
                        'mapstar_pending_seller_chat',
                        JSON.stringify(target)
                      )
                    } catch {}
                    handleTabChange('chat')
                  }}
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
                  onOpenListingDetail={openListing}
                  onOpenSettings={() => handleTabChange('settings')}
                  onUserUpdated={(updatedUser) => updateUser(updatedUser)}
                />
              )}

              {/* TAB 3: Main Listings Feed & Interactive Map */}
              {tab === 'listings' && bottomTab === 'listings' && (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-transparent">
            {/* =========================================================================
                FLOATING PILL SEARCH BAR + CATEGORY PILLS
               ========================================================================= */}
            <div className="shrink-0 px-3.5 sm:px-6 pt-3.5 pb-2.5 z-10">
              <div className="flex flex-col gap-3 max-w-4xl mx-auto">
                {/* Floating Pill Search & Filters Bar */}
                <div className="w-full flex items-center">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      executeSmartSearch()
                    }}
                    className="relative flex-1 flex items-center h-[52px] rounded-full bg-white dark:bg-[#0E192D] border border-[#3B6FE0]/25 dark:border-[#223250] border-l-[4px] border-l-[#D4AF37] shadow-[0_10px_28px_-10px_rgba(15,27,45,0.22)] focus-within:ring-[3px] focus-within:ring-[#3B6FE0]/25 transition"
                  >
                    <Search className="ml-4 h-5 w-5 text-[#0F1E3D]/70 dark:text-[#93A7C4] shrink-0 pointer-events-none" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={() => setSearchFocused(true)}
                      onBlur={() => setSearchFocused(false)}
                      placeholder={searchFocused ? 'Describe what you want...' : ''}
                      className="h-full min-w-0 flex-1 px-3 text-[14px] bg-transparent border-0 text-[#0F1E3D] dark:text-slate-100 placeholder:text-[#64748B] dark:placeholder:text-[#7F9CC4] focus-visible:ring-0 focus-visible:ring-offset-0 rounded-none"
                    />
                    <SmartSearchPlaceholder active={!searchQuery && !searchFocused} />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={clearSmartSearch}
                        aria-label="Clear search"
                        className="text-slate-400 hover:text-[#0F1E3D] dark:text-slate-500 dark:hover:text-slate-200 p-1.5 mr-1 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                    {/* Conditional Search button: only while there's a query */}
                    {searchQuery && (
                      <button
                        type="submit"
                        disabled={smartLoading}
                        className="mr-1.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#C9A227]/70 bg-[#2A54BF] px-3.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#1E4296] active:scale-95 cursor-pointer animate-in fade-in slide-in-from-right-2 duration-200"
                      >
                        <Search className="h-3.5 w-3.5" />
                        {smartLoading ? '...' : 'Search'}
                      </button>
                    )}

                    <span className="h-6 w-px bg-slate-200 dark:bg-[#223250] shrink-0" />

                    {/* Integrated Filter Trigger inside Pill */}
                    <button
                      type="button"
                      onClick={() => setFilterOpen(true)}
                      className={`h-full px-4 sm:px-5 rounded-r-full flex items-center gap-2 text-[14px] font-bold transition cursor-pointer shrink-0 ${
                        activeFilterCount > 0
                          ? 'text-[#1D5BFF] dark:text-[#7FA8FF]'
                          : 'text-[#0F1E3D] hover:text-[#1D5BFF] dark:text-[#EAF2FF] dark:hover:text-[#7FA8FF]'
                      }`}
                      title="Open advanced filters"
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      <span>Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="flex h-5 min-w-5 px-1 items-center justify-center rounded-full bg-[#0F1E3D] text-[#F5D76E] text-[10px] font-extrabold">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>
                  </form>
                </div>

                {/* Smart Search Live Preview / Clarification / Empty / Error States */}
                {smartPreview && !smartResults && !smartClarification && (
                  <div className="flex flex-wrap items-center gap-1.5 px-2 text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
                    <span className="font-semibold">Understood:</span>
                    {smartPreview.category && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        {smartPreview.category.replace('_', ' ')}
                      </span>
                    )}
                    {smartPreview.location?.city && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        {smartPreview.location.area ? `${smartPreview.location.area}, ` : ''}{smartPreview.location.city}
                      </span>
                    )}
                    {smartPreview.maxPrice && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        Max ₦{Number(smartPreview.maxPrice).toLocaleString()}
                      </span>
                    )}
                    {smartPreview.bedrooms !== null && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        {smartPreview.bedrooms} BR
                      </span>
                    )}
                    {smartPreview.brand && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        {smartPreview.brand}
                      </span>
                    )}
                    {smartPreview.withoutAgent && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] font-medium">
                        Direct Seller
                      </span>
                    )}
                  </div>
                )}

                {smartClarification?.ambiguities?.[0] && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-900 dark:text-amber-200">
                      {smartClarification.ambiguities[0].message}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {smartClarification.ambiguities[0].options.map((opt: any) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => executeSmartSearch({ ...smartClarification, ...opt.patch, confidence: 0.9 })}
                          className="px-2.5 py-1 rounded-full bg-white dark:bg-[#0B1220] border border-amber-300 dark:border-amber-700 font-semibold text-amber-900 dark:text-amber-100 hover:bg-amber-100 cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {smartError && (
                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {smartError}
                  </div>
                )}

                {smartEmptyMessage && (
                  <div className="p-3 rounded-2xl bg-white dark:bg-[#0E192D] border border-[#DCE7F7] dark:border-[#223250] text-xs text-[#5F7291] dark:text-[#93A7C4] font-medium">
                    {smartEmptyMessage}
                  </div>
                )}

                {/* Scrollable Category Pills (Active: Navy + Gold border) + Compact Map Toggle */}
                <div className="flex items-center gap-2 w-full">
                  <div
                    data-no-swipe="true"
                    onTouchMove={(e) => e.stopPropagation()}
                    className="flex flex-1 items-center gap-2 overflow-x-auto no-scrollbar py-0.5 [touch-action:pan-x_pan-y]"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveCategory('ALL')}
                      aria-pressed={activeCategory === 'ALL'}
                      className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-bold transition-all cursor-pointer ${
                        activeCategory === 'ALL'
                          ? 'bg-[#0F1E3D] text-white border-2 border-[#D4AF37] shadow-[0_4px_12px_-4px_rgba(15,30,61,0.4)]'
                          : 'bg-white text-[#0F1E3D] border border-white/80 shadow-[0_2px_8px_-4px_rgba(15,27,45,0.12)] hover:bg-[#F6F9FF] dark:bg-[#0E192D] dark:text-[#EAF2FF] dark:border-[#223250]'
                      }`}
                    >
                      <LayoutGrid className="h-4 w-4" />
                      <span>All</span>
                      <span className={`text-[12px] font-extrabold ${activeCategory === 'ALL' ? 'text-white/95' : 'text-[#0F1E3D]/70 dark:text-[#93A7C4]'}`}>
                        {listingsData.length}
                      </span>
                    </button>
                    {LISTING_CATEGORIES.map((catId) => {
                      const meta = MARKETPLACE_CATEGORIES[catId]
                      const count = listingsData.filter((l) => normalizeCategory(l.category) === catId).length
                      const isActive = activeCategory === catId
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
                          aria-pressed={isActive}
                          className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-bold transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#0F1E3D] text-white border-2 border-[#D4AF37] shadow-[0_4px_12px_-4px_rgba(15,30,61,0.4)]'
                              : 'bg-white text-[#0F1E3D] border border-white/80 shadow-[0_2px_8px_-4px_rgba(15,27,45,0.12)] hover:bg-[#F6F9FF] dark:bg-[#0E192D] dark:text-[#EAF2FF] dark:border-[#223250]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{meta.shortLabel}</span>
                          <span className={`text-[12px] font-extrabold ${isActive ? 'text-white/95' : 'text-[#0F1E3D]/70 dark:text-[#93A7C4]'}`}>
                            {count}
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Compact Map/List Toggle Pill */}
                  <button
                    type="button"
                    onClick={() => setView(view === 'list' ? 'map' : 'list')}
                    aria-label={view === 'list' ? 'Switch to map view' : 'Switch to list view'}
                    className={`shrink-0 h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-bold transition cursor-pointer shadow-[0_2px_8px_-4px_rgba(15,27,45,0.15)] ${
                      view === 'map'
                        ? 'bg-[#0F1E3D] text-white border-2 border-[#D4AF37]'
                        : 'bg-white text-[#0F1E3D] border border-white/80 hover:bg-[#F6F9FF] dark:bg-[#0E192D] dark:text-[#EAF2FF] dark:border-[#223250]'
                    }`}
                    title={view === 'list' ? 'Map view' : 'List view'}
                  >
                    {view === 'list' ? (
                      <>
                        <MapIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Map</span>
                      </>
                    ) : (
                      <>
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">List</span>
                      </>
                    )}
                  </button>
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
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500/50" />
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
                        <strong className="text-[#0F1B2D] dark:text-white font-bold">{filtered.length}</strong> {filtered.length === 1 ? 'listing' : 'listings'}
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
                className={`flex-1 flex flex-col h-full bg-[#EEF3FB] dark:bg-[#070B14] overflow-hidden transition-all duration-300 ${
                  view === 'list' ? 'flex' : 'hidden'
                }`}
              >
                {/* Scrollable Listings Feed */}
                <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 pt-2 pb-28 relative">
                  <div className="max-w-4xl mx-auto space-y-4">
                    {!listingsLoaded ? (
                      <MapstarLoader label="Loading Mapstar listings…" />
                    ) : filtered.length === 0 ? (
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
                      <div className="grid gap-3.5 grid-cols-1 md:grid-cols-2">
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
              </div>
            </div>
          </div>
        )}
            </div>
          ))}
        </div>
      </main>

      {/* =========================================================================
          FLOATING SAVED PILL ON BOTTOM LEFT IN 'listings' TAB
         ========================================================================= */}
      {bottomTab === 'listings' && (
        <div className="fixed bottom-24 sm:bottom-24 left-3.5 sm:left-6 z-40 pointer-events-auto animate-in fade-in duration-200">
          <button
            type="button"
            onClick={() => setSavedSheetOpen(true)}
            className="group flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0F1E3D] hover:bg-[#162B56] text-white text-[14px] font-bold shadow-[0_8px_22px_-6px_rgba(15,30,61,0.55)] border-2 border-[#D4AF37] hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer"
            title="View saved listings"
          >
            <Bookmark className={`h-4 w-4 ${savedCount > 0 ? 'fill-[#F5D76E] text-[#F5D76E]' : 'text-white'} transition-transform group-hover:scale-110`} />
            <span className="tracking-tight">Saved</span>
            {savedCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#D4AF37] text-[#0F1E3D] text-[10px] font-extrabold leading-tight">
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
        unreadChatCount={unreadChatCount}
        onPostListing={() => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
          } else if (canPostListings) {
            setListPropertyOpen(true)
          } else {
            handleTabChange('me')
            toast.info('Post Listing unlocks once your seller application is approved. Apply in Me.')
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
        onCategoryChange={setActiveCategory}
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
        onViewInMap={(listing) => {
          setDetailOpen(false)
          setSelectedId(listing.id)
          setBottomTab('listings')
          setView('map')
        }}
        onMessageSeller={async (listing) => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
            toast.info('Please sign in to message the seller.')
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
          // Stage 1 (Negotiation): Create or reuse the active deal BEFORE
          // opening the DM so it is immediately pinned as "Negotiation in
          // progress" in the chat. Failures are surfaced, never swallowed.
          let startedDealId: string | undefined
          try {
            const dealRes = await fetch('/api/deals', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'CREATE',
                listingId: listing.id,
                ...(Number(listing.annualRent) > 0 ? { agreedPrice: listing.annualRent } : {}),
              }),
            })
            const dealData = await dealRes.json().catch(() => ({}))
            if (dealRes.ok) {
              startedDealId = dealData.deal?.id
              toast.success(
                dealData.existing
                  ? 'Negotiation already in progress for this listing — pinned in chat.'
                  : 'Deal started — negotiation in progress, pinned in chat.'
              )
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('mapstar:deal-created'))
              }
            } else {
              toast.error(dealData.error || 'Chat opened, but the deal could not be started.')
            }
          } catch {
            toast.error('Chat opened, but the deal could not be started.')
          }
          setDetailOpen(false)
          setPendingDirectMessage({
            targetUserId: listing.sellerId,
            targetName: listing.sellerName || 'Seller',
            targetRole: (listing.sellerRole as any) || 'MEMBER',
            listing,
            dealId: startedDealId,
          })
          setBottomTab('chat')
        }}
        onViewSellerProfile={(listing) => {
          if (!listing.sellerId) return
          setSellerProfileUser({
            id: listing.sellerId,
            fullName: listing.sellerName || 'Seller',
            role: listing.sellerRole || 'MEMBER',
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
          if (!listing.sellerId) {
            toast.error('Seller contact information is unavailable for this listing.')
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
            toast.success('Deal started in Negotiation! Pinned to your chat.')
            setDetailOpen(false)
            setPendingDirectMessage({
              targetUserId: listing.sellerId,
              targetName: listing.sellerName || 'Seller',
              targetRole: (listing.sellerRole as any) || 'MEMBER',
              listing,
              dealId: data.deal?.id,
            })
            setBottomTab('chat')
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
        approvedCategories={
          user?.role === 'ADMIN' ? null : ((user as any)?.approvedCategories ?? null)
        }
        onListingCreated={handleListingCreated}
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
        activeChatChannelId={activeChatChannelId}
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

