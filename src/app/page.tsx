'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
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
  Scale,
  ShieldAlert,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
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
import FilterPanel, { DEFAULT_FILTERS, FilterState } from '@/components/mapstar/filter-panel'
import LoginSignupDialog, { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import ListPropertyDialog from '@/components/mapstar/list-property-dialog'
import WelcomeOnboardingModal from '@/components/mapstar/welcome-onboarding-modal'
import NewUserBanner from '@/components/mapstar/new-user-banner'
import BottomNavigation, { NavTab } from '@/components/mapstar/bottom-navigation'
import ChatView from '@/components/mapstar/chat-view'
import MeView from '@/components/mapstar/me-view'
import StarPowerView from '@/components/mapstar/star-power-view'
import SettingsView from '@/components/mapstar/settings-view'
import MapstarAppIcon from '@/components/mapstar/app-icon'
import CallOverlay, { CallTarget } from '@/components/mapstar/call-overlay'
import NotificationManager from '@/components/mapstar/notification-manager'
import AccountAppealPortal from '@/components/mapstar/account-appeal-portal'
import { MOCK_LISTINGS, MockListing, formatNaira } from '@/lib/mock-data'
import { primeAudioContext } from '@/lib/notifications'
import { toast } from 'sonner'

// Interactive Google Maps & Turn-by-Turn Directions Component
const MapView = dynamic(() => import('@/components/mapstar/map-view'), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex flex-col items-center justify-center bg-[#F6F9FF] dark:bg-[#0B1220] text-sm text-[#5F7291] dark:text-[#93A7C4] gap-2">
      <div className="h-6 w-6 border-2 border-[#3B6FE0] border-t-transparent rounded-full animate-spin" />
      <span>Loading Google Maps Navigation…</span>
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
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_FILTERS })
  const [filterOpen, setFilterOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeCity, setActiveCity] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [fees, setFees] = useState<any>(null)
  const [showQuickFilters, setShowQuickFilters] = useState(true)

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

  // Functional saved / bookmarked listings state (isolated per authenticated user)
  const [savedListingIds, setSavedListingIds] = useState<string[]>([])
  const [savedSheetOpen, setSavedSheetOpen] = useState(false)
  const [accountAppealOpen, setAccountAppealOpen] = useState(false)

  // Unlock the shared audio context on the first interaction so incoming call
  // ringtones are audible (mobile browsers keep it suspended until a gesture).
  useEffect(() => {
    const unlock = () => primeAudioContext()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    window.addEventListener('touchstart', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('touchstart', unlock)
    }
  }, [])

  useEffect(() => {
    if (!user) {
      setSavedListingIds([])
      return
    }

    try {
      const stored = localStorage.getItem(`mapstar_saved_listings:${user.id}`)
      const parsed = stored ? JSON.parse(stored) : []
      setSavedListingIds(Array.isArray(parsed) ? parsed : [])
    } catch {
      setSavedListingIds([])
    }
  }, [user?.id])

  function toggleSaveListing(id: string) {
    if (!user) {
      setAuthMode('login')
      setAuthOpen(true)
      toast.info('Log in to save listings')
      return
    }

    setSavedListingIds((prev) => {
      const exists = prev.includes(id)
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id]
      try {
        localStorage.setItem(`mapstar_saved_listings:${user.id}`, JSON.stringify(next))
      } catch {}
      if (exists) {
        toast.info('Lodge removed from saved list')
      } else {
        toast.success('Lodge saved to your account')
      }
      return next
    })
  }

  function clearAllSaved() {
    if (!user) return
    setSavedListingIds([])
    try {
      localStorage.removeItem(`mapstar_saved_listings:${user.id}`)
    } catch {}
    toast.info('All saved lodges cleared')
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
        }
      })
      .catch(() => {})
  }, [])

  // Load current user on mount with instant local cache rehydration + sync on focus
  useEffect(() => {
    try {
      const cached = localStorage.getItem('mapstar_user')
      if (cached) {
        setUser(JSON.parse(cached))
      }
    } catch {}

    const syncUser = () => {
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
    }

    syncUser()
    window.addEventListener('focus', syncUser)
    return () => window.removeEventListener('focus', syncUser)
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
      if (activeCity && l.city !== activeCity) return false
      if (filters.city && l.city !== filters.city) return false
      if (filters.propertyTypes.length && !filters.propertyTypes.includes(l.propertyType)) return false
      if (l.annualRent < filters.minRent || l.annualRent > filters.maxRent) return false
      if (!filters.statuses.includes(l.status)) return false
      if (filters.verifiedOnly && !l.physicallyVerified) return false
      if (filters.featuredOnly && !l.featured) return false
      if (filters.fairPriceOnly && !l.fairPriceBadge) return false
      if (filters.has360 && !l.has360Tour) return false
      if (filters.hasVideo && !l.hasVideoWalkthrough) return false
      if (filters.furnished && !l.furnished) return false
      if (filters.hasBorehole && !l.hasBorehole) return false
      if (filters.hasPrepaidMeter && !l.hasPrepaidMeter) return false
      if (filters.hasInsideToilet && !l.hasInsideToilet) return false
      if (filters.hasCCTV && !l.hasCCTV) return false
      if (filters.hasGenerator && !l.hasGenerator) return false
      if (filters.hasWiFi && !l.hasWiFi) return false
      if (searchQuery) {
        const q = searchQuery.toLowerCase()
        if (
          !l.title.toLowerCase().includes(q) &&
          !l.area.toLowerCase().includes(q) &&
          !l.city.toLowerCase().includes(q)
        )
          return false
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
  }, [listingsData, filters, activeCity, searchQuery])

  const selected = useMemo(
    () => filtered.find((l) => l.id === selectedId) ?? listingsData.find((l) => l.id === selectedId) ?? null,
    [selectedId, filtered, listingsData]
  )

  // Computed fees for the selected listing
  const computedFees = useMemo(() => {
    if (!selected || !fees) return null
    const successFee = Math.round((selected.annualRent * fees.successFeePercent) / 100)
    const agentFeeCap = Math.round((selected.annualRent * fees.agentFeeCapPercent) / 100)
    const stampDuty = Math.round((selected.annualRent * fees.stampDutyPercent) / 100)
    return {
      successFee,
      agentFeeCap,
      stampDuty,
      tenantServiceFee: fees.tenantServiceFeeNaira,
      agreementFee: fees.agreementFeeNaira,
      totalTenantPays:
        selected.annualRent + selected.cautionFee + stampDuty + fees.tenantServiceFeeNaira + fees.agreementFeeNaira,
      totalLandlordReceives: selected.annualRent - successFee - agentFeeCap,
    }
  }, [selected, fees])

  async function openListing(id: string) {
    setSelectedId(id)
    setDetailOpen(true)

    // A chat attachment can point at a listing that was created after this
    // tab loaded (or after a failed catalogue fetch). Pull the fresh catalogue
    // and merge it so both the sender and receiver can open the same lodge.
    if (listingsData.some((l) => l.id === id)) return

    // Demo/legacy attachments reference the bundled catalogue. Ensure that
    // listing is actually present in the modal's data source too.
    const mockListing = MOCK_LISTINGS.find((l) => l.id === id)
    if (mockListing) {
      setListingsData((prev) =>
        prev.some((l) => l.id === mockListing.id) ? prev : [mockListing, ...prev]
      )
      return
    }

    try {
      const res = await fetch('/api/listings', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.listings) && data.listings.length > 0) {
          setListingsData((prev) => {
            const map = new Map(prev.map((l) => [l.id, l]))
            data.listings.forEach((l: MockListing) => map.set(l.id, l))
            return Array.from(map.values())
          })
        }
      }
    } catch {}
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
      className="flex flex-col h-screen h-[100dvh] max-h-[100dvh] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] overflow-hidden transition-colors duration-200"
    >
      {/* =========================================================================
          TOP HEADER: Pure, Centered Mapstar Brand Header
          (Search, filters, theme toggle, sign in/login, and list options moved)
         ========================================================================= */}
      <header className="brand-header shrink-0 bg-white/90 dark:bg-[#101A2B]/95 py-3 px-4 z-20 backdrop-blur-xl transition-colors">
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#FFFDF6] via-white/60 to-white/0 dark:from-[#1B2B45] dark:via-[#101A2B]/60 dark:to-transparent" />
        <div className="relative flex flex-col items-center justify-center text-center">
          <div
            className="flex items-center gap-2.5 cursor-pointer group"
            onClick={() => {
              setBottomTab('listings')
              resetFilters()
            }}
          >
            <MapstarAppIcon className="h-9 w-9 sm:h-10 sm:w-10 drop-shadow-[0_4px_10px_rgba(201,162,39,0.35)] group-hover:scale-105 group-hover:-rotate-3 transition-transform duration-300" />
            <div className="flex items-end gap-1.5">
              <span className="brand-wordmark-gold text-[22px] sm:text-[26px] font-black tracking-tight leading-none pb-0.5">
                Mapstar
              </span>
              <span className="gold-chip text-[9px] font-mono font-black tracking-[0.18em] px-1.5 py-[3px] rounded-sm mb-0.5">
                PRO
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="h-px w-8 bg-gradient-to-r from-transparent to-[#C9A227]/70" />
            <p className="text-[10px] text-[#5F7291] dark:text-[#93A7C4] font-semibold tracking-[0.16em] uppercase">
              Verified Lodges · Regulated Fees
            </p>
            <span className="h-px w-8 bg-gradient-to-l from-transparent to-[#C9A227]/70" />
          </div>
        </div>
      </header>

      {/* Account Sanction Banner (if currently logged-in account is BANNED or SUSPENDED) */}
      {user && (user.status === 'BANNED' || user.status === 'SUSPENDED') && (
        <div className="shrink-0 bg-rose-600 text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 z-20 shadow-md">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="font-semibold truncate">
              Your account is {user.status === 'BANNED' ? 'permanently banned' : 'temporarily suspended'}
              {user.suspensionReason ? `: ${user.suspensionReason}` : '.'}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setAccountAppealOpen(true)}
            className="h-7 px-3 bg-white text-rose-700 hover:bg-rose-50 font-bold text-[11px] rounded-lg shrink-0 cursor-pointer inline-flex items-center gap-1"
          >
            <Scale className="h-3 w-3" />
            <span>Appeal / View Admin Response</span>
          </Button>
        </div>
      )}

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
              {tab === 'chat' && (
                <ChatView
                  user={user}
                  active={bottomTab === 'chat'}
                  onOpenAuth={(mode) => {
                    setAuthMode(mode || 'login')
                    setAuthOpen(true)
                  }}
                  onOpenListingDetail={openListing}
                  onStartVoiceCall={(target) => setActiveCallTarget(target)}
                />
              )}

              {/* TAB: Settings & Platform Regulations */}
              {tab === 'settings' && (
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
              {tab === 'star_power' && (
                <StarPowerView
                  user={user}
                  onOpenListingDetail={openListing}
                />
              )}

              {/* TAB 2: User Profile / Me */}
              {tab === 'me' && (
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
              {tab === 'listings' && (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* =========================================================================
                MIDDLE ROW: Search + Filter Bar
               ========================================================================= */}
            <div className="shrink-0 bg-white dark:bg-[#101A2B] border-b border-[#DCE7F7] dark:border-[#223250] px-3 py-2.5 sm:px-5 sm:py-3 z-10 transition-colors">
              <div className="flex flex-col gap-2.5 max-w-full mx-auto">
                {/* Unified Search & Filter Command Bar */}
                <div className="w-full flex items-center">
                  <div className="relative flex-1 flex items-center">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4] pointer-events-none" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search lodge, area (e.g. Eziobodo, New Haven, Ikenegbu)..."
                      className="h-10 pl-10 pr-24 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-slate-900 dark:text-slate-100 placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB] rounded-xl shadow-2xs"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-22 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#5F7291] dark:text-slate-500 dark:hover:text-slate-300 p-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {/* Integrated Filter Trigger inside Search Bar */}
                    <button
                      onClick={() => setFilterOpen(true)}
                      className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        activeFilterCount > 0
                          ? 'gold-chip border border-[#E4C35A] shadow-xs'
                          : 'bg-white dark:bg-[#0B1220] text-[#1E3355] dark:text-[#EAF2FF] hover:text-[#3B6FE0] dark:hover:text-[#7FA8FF] border border-[#DCE7F7] dark:border-[#223250] shadow-2xs'
                      }`}
                      title="Open advanced lodge filters"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#3B6FE0] text-[9px] font-bold">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {/* View Switcher taking the full row */}
                <div className="w-full">
                  <div className="flex items-center w-full rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF] dark:bg-[#0B1220] p-1 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setView('list')}
                      className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        view === 'list'
                          ? 'bg-[#3B6FE0] text-white shadow-md shadow-[#3B6FE0]/25 dark:bg-[#2E5CCB]'
                          : 'text-[#5F7291] dark:text-[#93A7C4] hover:text-[#0F1B2D] dark:hover:text-[#EAF2FF]'
                      }`}
                      title="Switch to Full Listings Gallery"
                    >
                      <LayoutGrid className="h-4 w-4" />
                      <span>Listings</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                          view === 'list'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#DCE7F7]/60 dark:bg-[#16233A] text-[#3B6FE0] dark:text-[#7FA8FF]'
                        }`}
                      >
                        {filtered.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setView('map')}
                      className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        view === 'map'
                          ? 'bg-[#3B6FE0] text-white shadow-md shadow-[#3B6FE0]/25 dark:bg-[#2E5CCB]'
                          : 'text-[#5F7291] dark:text-[#93A7C4] hover:text-[#0F1B2D] dark:hover:text-[#EAF2FF]'
                      }`}
                      title="Switch to Full Interactive Map with GPS Tools & Radar Scan"
                    >
                      <MapIcon className="h-4 w-4" />
                      <span>Map View</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Quick Filters & Lodge Availability Bar */}
                <div className="pt-1.5 border-t border-[#DCE7F7]/70 dark:border-[#223250]">
                  <div className="flex items-center justify-between gap-2 overflow-x-auto text-xs pb-1">
                    {/* Toggle Button for Quick Filters */}
                    <button
                      type="button"
                      onClick={() => setShowQuickFilters((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold text-[#8A6A10] dark:text-[#E4C35A] hover:bg-[#FCF9EF] dark:hover:bg-[#1B2B45] border border-[#E4C35A]/60 dark:border-[#C9A227]/40 transition-all cursor-pointer shrink-0 shadow-2xs"
                      title={showQuickFilters ? 'Hide quick filters to save space' : 'Show quick filters'}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#C9A227]" />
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
                    <div className="flex items-center gap-2.5 text-[11px] text-[#5F7291] dark:text-[#93A7C4] shrink-0">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500/50" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.available}</strong> Available
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500 shadow-xs shadow-amber-500/50" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.comingSoon}</strong> Soon
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#3B6FE0] shadow-xs shadow-[#3B6FE0]/40" />
                        <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.inspection}</strong> In Inspection
                      </span>
                      <span className="hidden sm:inline text-slate-400 dark:text-slate-600">·</span>
                      <span className="shrink-0 hidden sm:inline">
                        <strong className="text-[#0F1B2D] dark:text-white font-bold">{filtered.length}</strong> {filtered.length === 1 ? 'lodge' : 'lodges'}
                      </span>
                    </div>
                  </div>

                  {/* Quick Filter Tag Chips (Collapsible to save space) */}
                  {showQuickFilters && (
                    <div className="flex items-center justify-between gap-2 pt-2 pb-0.5 border-t border-[#DCE7F7]/50 dark:border-[#223250]/60 overflow-x-auto text-[11px] animate-in fade-in slide-in-from-top-1 duration-150">
                      <div className="flex items-center gap-1.5 shrink-0 py-0.5">
                        <button
                          onClick={() => patchFilters({ verifiedOnly: !filters.verifiedOnly })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.verifiedOnly
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2E5CCB]'
                              : 'bg-white text-[#5F7291] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#101A2B] dark:text-[#93A7C4] dark:border-[#223250]'
                          }`}
                        >
                          🛡️ Verified Only
                        </button>
                        <button
                          onClick={() => patchFilters({ fairPriceOnly: !filters.fairPriceOnly })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.fairPriceOnly
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2E5CCB]'
                              : 'bg-white text-[#5F7291] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#101A2B] dark:text-[#93A7C4] dark:border-[#223250]'
                          }`}
                        >
                          ⚖️ Fair Price
                        </button>
                        <button
                          onClick={() => patchFilters({ hasBorehole: !filters.hasBorehole })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasBorehole
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2E5CCB]'
                              : 'bg-white text-[#5F7291] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#101A2B] dark:text-[#93A7C4] dark:border-[#223250]'
                          }`}
                        >
                          💧 Borehole Water
                        </button>
                        <button
                          onClick={() => patchFilters({ hasPrepaidMeter: !filters.hasPrepaidMeter })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasPrepaidMeter
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2E5CCB]'
                              : 'bg-white text-[#5F7291] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#101A2B] dark:text-[#93A7C4] dark:border-[#223250]'
                          }`}
                        >
                          ⚡ Prepaid NEPA
                        </button>
                        <button
                          onClick={() => patchFilters({ hasWiFi: !filters.hasWiFi })}
                          className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                            filters.hasWiFi
                              ? 'bg-[#3B6FE0] text-white shadow-xs dark:bg-[#2E5CCB]'
                              : 'bg-white text-[#5F7291] hover:text-slate-900 border border-[#DCE7F7] shadow-2xs dark:bg-[#101A2B] dark:text-[#93A7C4] dark:border-[#223250]'
                          }`}
                        >
                          📶 WiFi Ready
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
                          className="text-[11px] text-[#3B6FE0] dark:text-[#7FA8FF] hover:underline font-semibold shrink-0 cursor-pointer"
                        >
                          Reset quick filters
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Workspace Container: Full View (Listings Gallery OR Full Interactive Map) */}
            <div className="flex-1 min-h-0 relative flex overflow-hidden">
              {/* Full Listings Feed View */}
              <div
                className={`flex-1 flex flex-col h-full bg-[#F6F9FF] dark:bg-[#080F1C] overflow-hidden transition-all duration-300 ${
                  view === 'list' ? 'flex' : 'hidden'
                }`}
              >
                {/* Scrollable Listings Feed */}
                <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 relative">
                  <div className="max-w-7xl mx-auto space-y-4 pb-20">
                    <NewUserBanner onOpenGuide={() => setOnboardingOpen(true)} />

                    {filtered.length === 0 ? (
                      <EmptyState onReset={resetFilters} />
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
                  </div>
                </div>
              </div>

              {/* Full Interactive Map View */}
              <div
                className={`flex-1 h-full w-full relative overflow-hidden transition-all duration-300 min-h-0 ${
                  view === 'map' ? 'block' : 'hidden'
                }`}
              >
                <MapView
                  listings={filtered}
                  selectedId={selectedId}
                  onSelect={openListing}
                  center={mapCenter}
                  zoom={13}
                  onResetFilters={resetFilters}
                  isVisible={view === 'map'}
                />

                {/* Floating Action Pill to Switch to List */}
                <div className="absolute top-14 sm:top-14 right-3 z-20 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => setView('list')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#101A2B]/95 hover:bg-[#F6F9FF] dark:hover:bg-[#14213A] text-[#3B6FE0] dark:text-[#EAF2FF] text-xs font-bold shadow-md border border-[#DCE7F7] dark:border-[#223250] hover:scale-105 active:scale-95 transition-all cursor-pointer backdrop-blur-md"
                    title="Switch to Listings Feed"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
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
            className="group flex items-center gap-2 px-3 py-2 rounded-2xl bg-white/95 dark:bg-[#101A2B]/95 hover:bg-[#F6F9FF] dark:hover:bg-[#14213A] text-[#3B6FE0] dark:text-[#EAF2FF] text-xs font-bold shadow-xl border border-[#DCE7F7] dark:border-[#223250] hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer backdrop-blur-md shadow-[#3B6FE0]/20 ring-1 ring-amber-400/20"
            title="View saved lodge listings"
          >
            <div className="relative">
              <Bookmark className={`h-4 w-4 ${savedListingIds.length > 0 ? 'fill-[#3B6FE0] text-[#3B6FE0] dark:fill-[#7FA8FF] dark:text-[#7FA8FF]' : 'text-[#3B6FE0] dark:text-[#7FA8FF]'} transition-transform group-hover:scale-110`} />
              {savedListingIds.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#3B6FE0] dark:bg-[#2E5CCB] text-white text-[8px] font-bold ring-1 ring-white dark:ring-[#101A2B]">
                  {savedListingIds.length}
                </span>
              )}
            </div>
            <span className="font-extrabold tracking-tight">Saved</span>
            {savedListingIds.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-100 dark:bg-amber-950/60 text-[#3B6FE0] dark:text-amber-300 text-[10px] font-bold">
                {savedListingIds.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* =========================================================================
          BOTTOM LAYER: Persistent Bottom Navigation Bar
          (Listings · Socials · [Post Listing (+) if Admin or Approved] · [Star Power if Admin] · Me · Settings)
         ========================================================================= */}
      <BottomNavigation
        currentTab={bottomTab}
        onTabChange={handleTabChange}
        onPostListing={() => {
          if (!user) {
            setAuthMode('login')
            setAuthOpen(true)
          } else if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
            toast.error(
              user.status === 'BANNED'
                ? 'Your account is permanently banned and cannot post listings.'
                : 'Your account is suspended and cannot post listings.'
            )
            setAccountAppealOpen(true)
          } else if (user.role === 'ADMIN' || user.role === 'LANDLORD' || user.role === 'AGENT') {
            setListPropertyOpen(true)
          } else {
            setBottomTab('me')
          }
        }}
        isLoggedIn={Boolean(user)}
        isAdmin={user?.role === 'ADMIN'}
        canPost={Boolean(
          user &&
          user.status !== 'BANNED' &&
          user.status !== 'SUSPENDED' &&
          (user.role === 'ADMIN' || user.role === 'LANDLORD' || user.role === 'AGENT')
        )}
      />

      {/* Drawers & Dialogs */}
      <FilterPanel
        open={filterOpen}
        onOpenChange={setFilterOpen}
        filters={filters}
        onChange={patchFilters}
        onReset={resetFilters}
      />
      <ListingDetail
        listing={selected}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        fees={computedFees}
        isSaved={selected ? savedListingIds.includes(selected.id) : false}
        onToggleSave={toggleSaveListing}
      />
      <SavedListingsSheet
        open={savedSheetOpen}
        onOpenChange={setSavedSheetOpen}
        savedListings={listingsData.filter((l) => savedListingIds.includes(l.id))}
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

      {/* Account Ban / Suspension Appeal Modal */}
      {user && accountAppealOpen && (
        <Dialog open={accountAppealOpen} onOpenChange={setAccountAppealOpen}>
          <DialogContent className="max-w-lg bg-white dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] rounded-2xl p-5 shadow-xl max-h-[85vh] overflow-y-auto z-[9999]">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold flex items-center gap-2">
                <Scale className="h-4 w-4 text-rose-600" />
                <span>Account Sanction &amp; Appeal Center</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-[#5F7291] dark:text-[#93A7C4]">
                Submit an appeal to Star Power Admin Review or view responses from Mapstar Trust &amp; Safety.
              </DialogDescription>
            </DialogHeader>
            <AccountAppealPortal
              sanctionedUser={{
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                phone: user.phone,
                status: user.status,
                suspensionReason: user.suspensionReason,
              }}
              onReinstated={async () => {
                try {
                  const res = await fetch('/api/auth/me', { cache: 'no-store' })
                  const d = await res.json()
                  if (d.user) updateUser(d.user)
                } catch {}
                setAccountAppealOpen(false)
              }}
            />
          </DialogContent>
        </Dialog>
      )}

    </div>
  )
}

function EmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="text-center py-16 px-4 rounded-2xl bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] shadow-sm my-4 max-w-md mx-auto">
      <div className="mx-auto h-12 w-12 rounded-full bg-amber-50 dark:bg-[#16233A] border border-amber-200 dark:border-[#223250] flex items-center justify-center mb-3">
        <Search className="h-5 w-5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
      </div>
      <h3 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">No lodges match your filters</h3>
      <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1.5 mb-5 max-w-xs mx-auto">
        Try adjusting your budget range, changing the city, or removing amenity restrictions.
      </p>
      <Button
        size="sm"
        onClick={onReset}
        className="btn-blue-luxe hover:brightness-105 text-white font-semibold text-xs px-4 h-9 shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
      >
        Reset all filters
      </Button>
    </div>
  )
}
