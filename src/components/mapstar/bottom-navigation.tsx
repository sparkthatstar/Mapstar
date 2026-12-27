'use client'

import { Home, User, Settings, Users, Plus } from 'lucide-react'

export type NavTab = 'listings' | 'chat' | 'support' | 'post_listing' | 'star_power' | 'me' | 'settings'

interface BottomNavigationProps {
  currentTab: NavTab
  onTabChange: (tab: NavTab) => void
  onPostListing?: () => void
  unreadChatCount?: number
  isLoggedIn?: boolean
  isAdmin?: boolean
  canPost?: boolean
}

export default function BottomNavigation({
  currentTab,
  onTabChange,
  onPostListing,
  unreadChatCount = 0,
  isLoggedIn = false,
  isAdmin = false,
  canPost = false,
}: BottomNavigationProps) {
  const baseTabs = [
    {
      id: 'listings' as NavTab,
      label: 'Listings',
      icon: Home,
      isStarPower: false,
      isPostListing: false,
    },
    {
      id: 'chat' as NavTab,
      label: 'Socials',
      icon: Users,
      badge: unreadChatCount > 0 ? unreadChatCount : undefined,
      isStarPower: false,
      isPostListing: false,
    },
  ]

  const postListingTab = {
    id: 'post_listing' as NavTab,
    label: 'Post Listing',
    icon: Plus,
    isStarPower: false,
    isPostListing: true,
  }

  const starPowerTab = {
    id: 'star_power' as NavTab,
    label: 'Star Power',
    icon: null,
    isStarPower: true,
    isPostListing: false,
  }

  const trailingTabs = [
    {
      id: 'me' as NavTab,
      label: 'Me',
      icon: User,
      isStarPower: false,
      isPostListing: false,
    },
    {
      id: 'settings' as NavTab,
      label: 'Settings',
      icon: Settings,
      isStarPower: false,
      isPostListing: false,
    },
  ]

  // Construct bottom navigation tabs: Listings · Socials · [Post Listing (+) if Admin or Approved] · [Star Power if Admin] · Me · Settings
  const showPostListing = Boolean(canPost || isAdmin)
  const tabs = [
    ...baseTabs,
    ...(showPostListing ? [postListingTab] : []),
    ...(isAdmin ? [starPowerTab] : []),
    ...trailingTabs,
  ]

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-50 px-2.5 sm:px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="pointer-events-auto max-w-lg mx-auto rounded-[28px] bg-white/95 dark:bg-[#101A2B]/95 backdrop-blur-xl shadow-[0_10px_35px_-10px_rgba(15,27,45,0.22)] border border-slate-200/80 dark:border-[#223250] py-1.5 px-2 flex items-center justify-around divide-x divide-slate-200/60 dark:divide-[#223250]/80">
        {tabs.map((tab) => {
          const isActive = currentTab === tab.id

          // POST LISTING BUTTON (Copies Star Power design structure with Silver gradient + Plus icon)
          if (tab.isPostListing) {
            return (
              <button
                key="post_listing"
                type="button"
                onClick={() => {
                  if (onPostListing) {
                    onPostListing()
                  } else {
                    onTabChange('post_listing')
                  }
                }}
                className="relative flex flex-col items-center justify-center -mt-3.5 group cursor-pointer px-1 sm:px-1.5 focus:outline-none"
                title="Post a new listing on Mapstar"
              >
                {/* Outer Champagne Gold Glow / Aura */}
                <div
                  className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-[#E4C35A] via-[#C9A227] to-[#F5E6B8] opacity-60 blur-md group-hover:opacity-100 group-hover:scale-110 transition-all duration-300"
                />

                {/* Shiny Metallic Gold Emblem */}
                <div
                  className="relative h-11 w-11 rounded-2xl bg-gradient-to-br from-[#F8EECB] via-[#E4C35A] to-[#B08A1E] p-0.5 shadow-lg shadow-[#C9A227]/40 border border-[#F5E6B8] backdrop-blur-md transition-all duration-200 group-hover:scale-108 active:scale-95"
                >
                  {/* Glossy sheen reflection */}
                  <div className="absolute inset-0 rounded-[14px] bg-gradient-to-b from-white/85 via-white/25 to-transparent pointer-events-none" />

                  <div className="h-full w-full rounded-[14px] flex items-center justify-center bg-gradient-to-b from-[#F3E2AC]/70 to-[#B08A1E]/60 relative">
                    <Plus className="h-6 w-6 stroke-[2.5] text-[#5C4506] filter drop-shadow-sm transition-transform group-hover:rotate-90 duration-200" />
                    {/* Sparkle Ping */}
                    <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-white shadow-xs animate-ping" />
                  </div>
                </div>

                {/* Label */}
                <span className="text-[10px] mt-1 tracking-tight font-extrabold text-[#A9821A] dark:text-[#E4C35A] transition-colors group-hover:text-[#A9821A] dark:group-hover:text-[#F5E6B8]">
                  Post Listing
                </span>
              </button>
            )
          }

          // STAR POWER BUTTON (Administrator Center)
          if (tab.isStarPower) {
            return (
              <button
                key="star_power"
                type="button"
                onClick={() => onTabChange('star_power')}
                className="relative flex flex-col items-center justify-center -mt-3.5 group cursor-pointer px-1 sm:px-1.5 focus:outline-none"
                title="Star Power — Administrator Database & Systems Center"
              >
                {/* Outer Golden Aura / Glow */}
                <div
                  className={`absolute -inset-1 rounded-2xl bg-gradient-to-tr from-amber-400 via-yellow-300 to-amber-200 transition-all duration-300 ${
                    isActive
                      ? 'opacity-100 blur-lg scale-110'
                      : 'opacity-50 blur-md group-hover:opacity-85'
                  }`}
                />

                {/* Mapstar Logo Emblem with Golden Glow */}
                <div
                  className={`relative h-11 w-11 rounded-2xl p-0.5 shadow-lg shadow-amber-500/50 border border-yellow-100/90 dark:border-yellow-200/90 backdrop-blur-md transition-all duration-200 group-hover:scale-108 overflow-hidden ${
                    isActive
                      ? 'scale-110 ring-2 ring-yellow-400 ring-offset-2 ring-offset-white dark:ring-offset-[#101A2B] shadow-amber-400/80'
                      : ''
                  }`}
                >
                  <svg
                    viewBox="0 0 64 64"
                    className="h-full w-full rounded-[13px] transition-transform group-hover:scale-105 duration-200"
                    fill="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="sp-gold-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FFF9E4" />
                        <stop offset="30%" stopColor="#F8E49B" />
                        <stop offset="62%" stopColor="#E9C55F" />
                        <stop offset="100%" stopColor="#C9A227" />
                      </linearGradient>
                      <linearGradient id="sp-bronze" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#C9A227" />
                        <stop offset="100%" stopColor="#A9821A" />
                      </linearGradient>
                      <linearGradient id="sp-pendant-fill" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#1E3355" />
                        <stop offset="100%" stopColor="#0F1B2D" />
                      </linearGradient>
                    </defs>
                    <rect width="64" height="64" rx="15" fill="url(#sp-gold-bg)" />
                    <path
                      d="M 32 11.75 L 37.58 26.15 L 52.52 27.05 L 41.0 36.5 L 44.6 50.9 L 32 42.8 L 19.4 50.9 L 23.0 36.5 L 11.48 27.05 L 26.42 26.15 Z"
                      fill="#FFFFFF"
                      stroke="#FFF9E6"
                      strokeWidth="0.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 32 44.0 L 26.8 36.2 A 6.0 6.0 0 1 1 37.2 36.2 Z"
                      fill="url(#sp-pendant-fill)"
                      stroke="url(#sp-bronze)"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    <circle cx="32" cy="33.8" r="2.2" fill="#FFFFFF" />
                  </svg>
                  {/* Glossy sheen reflection */}
                  <div className="absolute inset-0 rounded-[14px] bg-gradient-to-b from-white/55 via-white/10 to-transparent pointer-events-none" />
                  {/* Sparkle Ping */}
                  <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-white shadow-xs animate-ping" />
                </div>

                {/* Label */}
                <span
                  className={`text-[10px] mt-1 tracking-tight font-extrabold transition-colors ${
                    isActive
                      ? 'text-[#3B6FE0] dark:text-[#7FA8FF] scale-105'
                      : 'text-amber-800 dark:text-amber-300/90'
                  }`}
                >
                  Star Power
                </span>
                {isActive && (
                  <span className="absolute -bottom-1 w-6 h-0.5 bg-[#3B6FE0] dark:bg-[#7FA8FF] rounded-full" />
                )}
              </button>
            )
          }

          // STANDARD NAVIGATION TAB
          const Icon = tab.icon!
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1 px-1.5 sm:px-2.5 transition-all cursor-pointer relative min-w-[46px] sm:min-w-[56px] ${
                isActive
                  ? 'text-[#1D5BFF] dark:text-[#7FA8FF] font-bold'
                  : 'text-[#0F1E3D]/80 hover:text-[#1D5BFF] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] font-medium'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 transition-transform ${
                    isActive ? 'scale-105 stroke-[2.2] fill-[#1D5BFF]/15' : 'stroke-[1.8]'
                  }`}
                />
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="absolute -top-1 -right-2.5 flex min-w-[16px] h-4 px-1 items-center justify-center rounded-full bg-emerald-600 text-[9.5px] font-extrabold text-white shadow-xs ring-1 ring-white dark:ring-[#101A2B]">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span className={`text-[11px] mt-0.5 tracking-tight ${isActive ? 'font-bold' : 'font-medium'}`}>
                {tab.label}
              </span>
              {isActive && (
                <span className="absolute -bottom-0.5 w-10 h-[2.5px] rounded-full bg-[#1D5BFF] dark:bg-[#7FA8FF]" />
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
