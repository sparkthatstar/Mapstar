'use client'

import { useEffect, useMemo, useState } from 'react'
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
  ArrowUpDown,
  X,
  HelpCircle,
  Plus,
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
import FilterPanel, { DEFAULT_FILTERS, FilterState } from '@/components/mapstar/filter-panel'
import LoginSignupDialog, { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import ListPropertyDialog from '@/components/mapstar/list-property-dialog'
import WelcomeOnboardingModal from '@/components/mapstar/welcome-onboarding-modal'
import NewUserBanner from '@/components/mapstar/new-user-banner'
import BottomNavigation, { NavTab } from '@/components/mapstar/bottom-navigation'
import ChatView from '@/components/mapstar/chat-view'
import MeView from '@/components/mapstar/me-view'
import StarPowerView from '@/components/mapstar/star-power-view'
import CustomerServiceView from '@/components/mapstar/customer-service-view'
import SettingsDialog from '@/components/mapstar/settings-dialog'
import MapstarAppIcon from '@/components/mapstar/app-icon'
import CallOverlay, { CallTarget } from '@/components/mapstar/call-overlay'
import NotificationManager from '@/components/mapstar/notification-manager'
import { MOCK_LISTINGS, MockListing, formatNaira } from '@/lib/mock-data'

// Interactive Google Maps & Turn-by-Turn Directions Component
const MapView = dynamic(() => import('@/components/mapstar/map-view'), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex flex-col items-center justify-center bg-[#FAF7F2] dark:bg-[#120C08] text-sm text-[#7C6859] dark:text-[#B8A598] gap-2">
      <div className="h-6 w-6 border-2 border-[#78350F] border-t-transparent rounded-full animate-spin" />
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
  const [settingsOpen, setSettingsOpen] = useState(false)

  // In-app voice calling state (Feature 5)
  const [activeCallTarget, setActiveCallTarget] = useState<CallTarget | null>(null)

  // Sync tab with URL search parameter (?tab=chat, ?tab=me, etc.) on initial mount and back/forward
  useEffect(() => {
    function readTabFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search)
        const tabParam = params.get('tab') as NavTab | null
        if (tabParam && ['listings', 'chat', 'me', 'star_power'].includes(tabParam)) {
          setBottomTab(tabParam)
        }
      } catch {}
    }

    readTabFromUrl()
    window.addEventListener('popstate', readTabFromUrl)
    return () => window.removeEventListener('popstate', readTabFromUrl)
  }, [])

  function handleTabChange(tab: NavTab) {
    if (tab === 'settings') {
      setSettingsOpen(true)
      return
    }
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

  // Ordered tabs available for swiping/sliding gestures
  const swipeableTabs = useMemo(() => {
    const list: NavTab[] = ['listings', 'chat', 'support']
    if (user?.role === 'ADMIN') {
      list.push('star_power')
    }
    list.push('me')
    return list
  }, [user?.role])

  const [touchStart, setTouchStart] = useState<{ x: number; y: number; time: number } | null>(null)
  const [dragOffset, setDragOffset] = useState<number>(0)
  const [isDragging, setIsDragging] = useState<boolean>(false)

  function handleTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 1) {
      const target = e.touches[0].target as HTMLElement | null
      // Do not initiate gesture if touching interactive components
      if (
        target &&
        (target.closest('[role="slider"]') ||
          target.closest('.mapboxgl-canvas') ||
          target.closest('.mapboxgl-map') ||
          target.closest('input[type="range"]') ||
          target.closest('input') ||
          target.closest('textarea') ||
          target.closest('[data-no-swipe="true"]'))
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
    if (!touchStart || e.touches.length === 0) return

    const currentX = e.touches[0].clientX
    const currentY = e.touches[0].clientY
    const deltaX = currentX - touchStart.x
    const deltaY = currentY - touchStart.y

    // If vertical scrolling is dominant, abort horizontal swipe
    if (Math.abs(deltaY) > Math.abs(deltaX) * 1.2 && !isDragging) {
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
      boundedDeltaX = deltaX * 0.25 // rubber-band resistance
    }

    if (Math.abs(deltaX) > 10) {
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

    // Thresholds: require at least 85px drag OR quick flick with 45px drag within 280ms
    const isFlick = elapsed < 280 && Math.abs(currentOffset) > 45
    const isDragPastThreshold = Math.abs(currentOffset) > 85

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

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="flex flex-col h-screen h-[100dvh] max-h-[100dvh] bg-[#FAF7F2] dark:bg-[#120C08] text-[#271810] dark:text-[#FAF6F0] overflow-hidden transition-colors duration-200"
    >
      {/* =========================================================================
          TOP HEADER: Pure, Centered Mapstar Brand Header
          (Search, filters, theme toggle, sign in/login, and list options moved)
         ========================================================================= */}
      <header className="shrink-0 bg-white/95 dark:bg-[#1A120B]/95 border-b border-[#E5DAC8] dark:border-[#382618] py-3 px-4 z-20 backdrop-blur-md transition-colors shadow-2xs">
        <div className="flex flex-col items-center justify-center text-center">
          <div
            className="flex items-center gap-2.5 cursor-pointer group"
            onClick={() => {
              setBottomTab('listings')
              resetFilters()
            }}
          >
            <MapstarAppIcon className="h-8 w-8 sm:h-9 sm:w-9 shadow-md shadow-amber-950/20 group-hover:scale-105 transition-transform" />
            <div className="flex items-center gap-1.5">
              <span className="text-xl sm:text-2xl font-extrabold text-[#271810] dark:text-[#FAF6F0] tracking-tight">
                Mapstar
              </span>
              <span className="text-[10px] font-mono font-bold text-[#78350F] dark:text-[#E0904E] bg-amber-100/90 dark:bg-[#382618] px-1.5 py-0.2 rounded border border-amber-300 dark:border-amber-700/50">
                PRO
              </span>
            </div>
          </div>
          <p className="text-[11px] text-[#7C6859] dark:text-[#B8A598] mt-0.5 font-medium tracking-tight">
            Verified Lodges · Regulated Fees
          </p>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        style={{
          transform: `translateX(${dragOffset}px)`,
          transition: isDragging ? 'none' : 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)',
        }}
        className="flex-1 min-h-0 relative flex flex-col overflow-hidden pb-16 will-change-transform"
      >
        {/* TAB 1: Real-time Property Socials & Community Hub */}
        {bottomTab === 'chat' && (
          <ChatView
            user={user}
            onOpenAuth={(mode) => {
              setAuthMode(mode || 'login')
              setAuthOpen(true)
            }}
            onOpenListingDetail={openListing}
            onStartVoiceCall={(target) => setActiveCallTarget(target)}
          />
        )}

        {/* TAB: Customer Service & Complaints Center */}
        {bottomTab === 'support' && (
          <CustomerServiceView
            user={user}
            onOpenAuth={(mode) => {
              setAuthMode(mode || 'login')
              setAuthOpen(true)
            }}
            onOpenListingDetail={openListing}
          />
        )}

        {/* TAB: Administrator Star Power Space */}
        {bottomTab === 'star_power' && (
          <StarPowerView
            user={user}
            onOpenListingDetail={openListing}
          />
        )}

        {/* TAB 2: User Profile / Me */}
        {bottomTab === 'me' && (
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
        {bottomTab === 'listings' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* =========================================================================
                MIDDLE ROW: Creatively Merged Search + Filter, plus Sorting & View Switcher
               ========================================================================= */}
            <div className="shrink-0 bg-white dark:bg-[#1A120B] border-b border-[#E5DAC8] dark:border-[#382618] px-3 py-2.5 sm:px-5 sm:py-3 z-10 transition-colors">
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 max-w-full mx-auto">
                {/* Unified Search & Filter Command Bar */}
                <div className="flex-1 flex items-center">
                  <div className="relative flex-1 flex items-center">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7C6859] dark:text-[#B8A598] pointer-events-none" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search lodge, area (e.g. Eziobodo, New Haven, Ikenegbu)..."
                      className="h-10 pl-10 pr-24 text-xs bg-[#FAF7F2] dark:bg-[#120C08] border-[#E5DAC8] dark:border-[#382618] text-slate-900 dark:text-slate-100 placeholder:text-[#7C6859] dark:placeholder:text-[#B8A598] focus:border-[#78350F] dark:focus:border-[#B45309] rounded-xl shadow-2xs"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-22 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#7C6859] dark:text-slate-500 dark:hover:text-slate-300 p-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {/* Integrated Filter Trigger inside Search Bar */}
                    <button
                      onClick={() => setFilterOpen(true)}
                      className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        activeFilterCount > 0
                          ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                          : 'bg-white dark:bg-[#FAF7F2] dark:bg-[#120C08] text-[#3B2314] dark:text-[#FAF6F0] hover:text-[#78350F] dark:hover:text-[#E0904E] border border-[#E5DAC8] dark:border-[#382618] shadow-2xs'
                      }`}
                      title="Open advanced lodge filters"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#78350F] text-[9px] font-bold">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Sorting and View Options in the Same Row */}
                <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0">
                  {/* Sorting dropdown */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-[11px] text-[#7C6859] dark:text-[#B8A598] font-medium shrink-0 flex items-center gap-1">
                      <ArrowUpDown className="h-3 w-3" /> Sort:
                    </span>
                    <select
                      value={filters.sort}
                      onChange={(e) => patchFilters({ sort: e.target.value })}
                      className="h-8.5 rounded-xl border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] px-2.5 text-xs text-slate-800 dark:text-slate-300 focus:outline-none focus:border-[#78350F] dark:focus:border-[#B45309] cursor-pointer shadow-2xs font-medium"
                    >
                      <option value="newest">Newest First</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="price_desc">Price: High to Low</option>
                    </select>
                  </div>

                  {/* Creative High-Visibility View Switcher (Listings vs Map) */}
                  <div className="inline-flex items-center gap-1.5">
                    {Boolean(user && (user.role === 'ADMIN' || user.role === 'LANDLORD' || user.role === 'AGENT')) && (
                      <button
                        type="button"
                        onClick={() => setListPropertyOpen(true)}
                        className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-2xl text-xs font-extrabold transition-all cursor-pointer bg-gradient-to-r from-slate-100 via-slate-200 to-slate-300 hover:from-slate-200 hover:to-slate-400 text-slate-800 border border-slate-300/90 dark:from-slate-700 dark:via-slate-600 dark:to-slate-700 dark:text-slate-100 dark:border-slate-500 shadow-sm hover:shadow-md active:scale-95 shrink-0"
                        title="Create a new property listing (+ Silver Button)"
                      >
                        <Plus className="h-4 w-4 stroke-[2.5] text-slate-700 dark:text-slate-200" />
                        <span className="hidden sm:inline font-bold text-[11px] tracking-tight">Post Listing</span>
                      </button>
                    )}

                    <div className="inline-flex items-center rounded-2xl border border-[#E5DAC8] dark:border-[#382618] bg-[#FAF7F2] dark:bg-[#120C08] p-1 shadow-sm">
                      <button
                        type="button"
                        onClick={() => setView('list')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          view === 'list'
                            ? 'bg-[#78350F] text-white shadow-md shadow-[#78350F]/25 dark:bg-[#B45309]'
                            : 'text-[#7C6859] dark:text-[#B8A598] hover:text-[#271810] dark:hover:text-[#FAF6F0]'
                        }`}
                        title="Switch to Full Listings Gallery"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>Listings</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                            view === 'list'
                              ? 'bg-white/20 text-white'
                              : 'bg-[#E5DAC8]/60 dark:bg-[#2A1810] text-[#78350F] dark:text-[#E0904E]'
                          }`}
                        >
                          {filtered.length}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setView('map')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          view === 'map'
                            ? 'bg-[#78350F] text-white shadow-md shadow-[#78350F]/25 dark:bg-[#B45309]'
                            : 'text-[#7C6859] dark:text-[#B8A598] hover:text-[#271810] dark:hover:text-[#FAF6F0]'
                        }`}
                        title="Switch to Full Interactive Map with GPS Tools & Radar Scan"
                      >
                        <MapIcon className="h-3.5 w-3.5" />
                        <span>Map View</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded-full uppercase tracking-wider font-extrabold ${
                            view === 'map'
                              ? 'bg-amber-400 text-slate-900 shadow-xs'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Live GPS
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* City Filter & Availability Status Bar */}
              <div className="flex items-center justify-between gap-3 mt-2.5 pt-2 border-t border-[#E5DAC8]/70 dark:border-[#382618] overflow-x-auto text-xs">
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setActiveCity(null)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                      activeCity === null
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309] font-semibold'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-[#070A12] dark:text-slate-400 dark:hover:text-slate-200 dark:border-slate-800/80'
                    }`}
                  >
                    All Cities
                  </button>
                  {CITIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setActiveCity(c.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                        activeCity === c.id
                          ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309] font-semibold'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-[#070A12] dark:text-slate-400 dark:hover:text-slate-200 dark:border-slate-800/80'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-[#7C6859] dark:text-[#B8A598] shrink-0">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500/50" />
                    <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.available}</strong> Available
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shadow-xs shadow-amber-500/50" />
                    <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.comingSoon}</strong> Soon
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#78350F] shadow-xs shadow-[#78350F]/40" />
                    <strong className="text-slate-800 dark:text-slate-200 font-semibold">{counts.inspection}</strong> In Inspection
                  </span>
                </div>
              </div>

              {/* Quick Filter Tag Chips (Visible in both List and Map views) */}
              <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-[#E5DAC8]/60 dark:border-[#382618]/70 overflow-x-auto text-[11px]">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] uppercase font-bold text-[#78350F] dark:text-[#E0904E] mr-1 shrink-0 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Quick filters:
                  </span>
                  <button
                    onClick={() => patchFilters({ verifiedOnly: !filters.verifiedOnly })}
                    className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                      filters.verifiedOnly
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                        : 'bg-white text-[#7C6859] hover:text-slate-900 border border-[#E5DAC8] shadow-2xs dark:bg-[#1A120B] dark:text-[#B8A598] dark:border-[#382618]'
                    }`}
                  >
                    🛡️ Verified Only
                  </button>
                  <button
                    onClick={() => patchFilters({ fairPriceOnly: !filters.fairPriceOnly })}
                    className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                      filters.fairPriceOnly
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                        : 'bg-white text-[#7C6859] hover:text-slate-900 border border-[#E5DAC8] shadow-2xs dark:bg-[#1A120B] dark:text-[#B8A598] dark:border-[#382618]'
                    }`}
                  >
                    ⚖️ Fair Price
                  </button>
                  <button
                    onClick={() => patchFilters({ hasBorehole: !filters.hasBorehole })}
                    className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                      filters.hasBorehole
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                        : 'bg-white text-[#7C6859] hover:text-slate-900 border border-[#E5DAC8] shadow-2xs dark:bg-[#1A120B] dark:text-[#B8A598] dark:border-[#382618]'
                    }`}
                  >
                    💧 Borehole Water
                  </button>
                  <button
                    onClick={() => patchFilters({ hasPrepaidMeter: !filters.hasPrepaidMeter })}
                    className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                      filters.hasPrepaidMeter
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                        : 'bg-white text-[#7C6859] hover:text-slate-900 border border-[#E5DAC8] shadow-2xs dark:bg-[#1A120B] dark:text-[#B8A598] dark:border-[#382618]'
                    }`}
                  >
                    ⚡ Prepaid NEPA
                  </button>
                  <button
                    onClick={() => patchFilters({ hasWiFi: !filters.hasWiFi })}
                    className={`rounded-full px-2.5 py-1 font-semibold transition shrink-0 cursor-pointer text-xs ${
                      filters.hasWiFi
                        ? 'bg-[#78350F] text-white shadow-xs dark:bg-[#B45309]'
                        : 'bg-white text-[#7C6859] hover:text-slate-900 border border-[#E5DAC8] shadow-2xs dark:bg-[#1A120B] dark:text-[#B8A598] dark:border-[#382618]'
                    }`}
                  >
                    📶 WiFi Ready
                  </button>
                </div>

                <div className="shrink-0 text-[11px] text-[#7C6859] dark:text-[#B8A598] hidden sm:block">
                  Showing <strong className="text-[#271810] dark:text-white font-bold">{filtered.length}</strong> {filtered.length === 1 ? 'lodge' : 'lodges'}
                </div>
              </div>
            </div>

            {/* Workspace Container: Full View (Listings Gallery OR Full Interactive Map) */}
            <div className="flex-1 min-h-0 relative flex overflow-hidden">
              {/* Full Listings Feed View */}
              <div
                className={`flex-1 flex flex-col h-full bg-[#FAF7F2] dark:bg-[#070A12] overflow-hidden transition-all duration-300 ${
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
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Floating Action Pill to Switch to Map */}
                  <div className="fixed bottom-20 sm:bottom-18 left-0 right-0 flex justify-center pointer-events-none z-30">
                    <button
                      type="button"
                      onClick={() => setView('map')}
                      className="pointer-events-auto flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#78350F] hover:bg-[#854D0E] dark:bg-[#B45309] dark:hover:bg-[#C2783B] text-white text-xs font-bold shadow-xl shadow-[#78350F]/35 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-amber-300/30"
                    >
                      <MapIcon className="h-4 w-4 text-amber-200" />
                      <span>Explore on Live Map ({filtered.length})</span>
                    </button>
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
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#1A120B]/95 hover:bg-[#FAF7F2] dark:hover:bg-[#251710] text-[#78350F] dark:text-[#FAF6F0] text-xs font-bold shadow-md border border-[#E5DAC8] dark:border-[#382618] hover:scale-105 active:scale-95 transition-all cursor-pointer backdrop-blur-md"
                    title="Switch to Listings Feed"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-[#78350F] dark:text-[#E0904E]" />
                    <span>View List ({filtered.length})</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =========================================================================
          BOTTOM LAYER: Persistent Bottom Navigation Bar
          (Listings · Chat · [Star Power if Admin] · Me · Settings)
         ========================================================================= */}
      <BottomNavigation
        currentTab={settingsOpen ? 'settings' : bottomTab}
        onTabChange={handleTabChange}
        isLoggedIn={Boolean(user)}
        isAdmin={user?.role === 'ADMIN'}
      />

      {/* Settings Dialog (Appearance theme, Login/Signup, Policies, Guide) */}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        user={user}
        onOpenAuth={(mode) => {
          setAuthMode(mode || 'login')
          setAuthOpen(true)
        }}
        onLogout={handleLogout}
        onOpenGuide={() => setOnboardingOpen(true)}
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
        onCallClosed={() => setActiveCallTarget(null)}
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

function EmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="text-center py-16 px-4 rounded-2xl bg-white dark:bg-[#1A120B] border border-[#E5DAC8] dark:border-[#382618] shadow-sm my-4 max-w-md mx-auto">
      <div className="mx-auto h-12 w-12 rounded-full bg-amber-50 dark:bg-[#2A1810] border border-amber-200 dark:border-[#523018] flex items-center justify-center mb-3">
        <Search className="h-5 w-5 text-[#78350F] dark:text-[#E0904E]" />
      </div>
      <h3 className="text-base font-bold text-[#271810] dark:text-[#FAF6F0]">No lodges match your filters</h3>
      <p className="text-xs text-[#7C6859] dark:text-[#B8A598] mt-1.5 mb-5 max-w-xs mx-auto">
        Try adjusting your budget range, changing the city, or removing amenity restrictions.
      </p>
      <Button
        size="sm"
        onClick={onReset}
        className="bg-[#78350F] hover:bg-[#854D0E] dark:bg-[#B45309] dark:hover:bg-[#C2783B] text-white font-semibold text-xs px-4 h-9 shadow-md shadow-[#78350F]/25 cursor-pointer"
      >
        Reset all filters
      </Button>
    </div>
  )
}
