'use client'

import { Clock, FileText, Image as ImageIcon, Music, Video } from 'lucide-react'

export function initialsOf(name?: string | null) {
  const clean = (name || 'Group').trim()
  if (!clean) return 'G'
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

const AVATAR_GRADIENTS = [
  'from-[#3B6FE0] to-[#2A54BF]',
  'from-emerald-600 to-teal-700',
  'from-amber-500 to-[#C9A227]',
  'from-violet-600 to-purple-700',
  'from-rose-500 to-pink-600',
  'from-sky-500 to-blue-600',
  'from-orange-500 to-amber-600',
]

export function gradientFor(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]
}

export function GroupAvatar({
  name,
  avatarUrl,
  size = 'md',
  online,
  seed,
  className = '',
}: {
  name?: string | null
  avatarUrl?: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  online?: boolean
  seed?: string
  className?: string
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-6 w-6 text-[9px] rounded-lg'
      : size === 'sm'
      ? 'h-8 w-8 text-[10px] rounded-xl'
      : size === 'lg'
      ? 'h-14 w-14 text-base rounded-2xl'
      : size === 'xl'
      ? 'h-20 w-20 text-2xl rounded-3xl'
      : 'h-11 w-11 text-xs rounded-2xl'
  return (
    <div className={`relative shrink-0 ${className}`}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name || 'Group'}
          className={`${sizeClass} object-cover ring-1 ring-black/5 bg-[#EDF3FD]`}
          loading="lazy"
        />
      ) : (
        <div
          className={`${sizeClass} bg-gradient-to-br ${gradientFor(
            seed || name || 'group'
          )} text-white flex items-center justify-center font-extrabold tracking-tight shadow-xs`}
        >
          {initialsOf(name)}
        </div>
      )}
      {online !== undefined && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
            online ? 'bg-emerald-500' : 'bg-slate-300'
          }`}
        />
      )}
    </div>
  )
}

export function formatClock(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })
}

export function formatListTime(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return formatClock(iso)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  if (isYesterday) return 'Yesterday'
  return d.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== now.getFullYear() ? { year: '2-digit' } : {}),
  })
}

export function formatDayLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  if (isYesterday) return 'Yesterday'
  return d.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  })
}

export function formatEventDate(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-NG', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatBytes(bytes?: number | null) {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatDuration(seconds?: number | null) {
  const s = Math.max(0, Math.round(seconds || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

export function formatDisappearing(seconds: number) {
  if (!seconds) return 'Off'
  if (seconds >= 86400) return `${Math.round(seconds / 86400)} day${seconds >= 172800 ? 's' : ''}`
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} hour${seconds >= 7200 ? 's' : ''}`
  return `${seconds} seconds`
}

export function mediaIconFor(type: string, mime?: string | null, className = 'h-5 w-5') {
  if (type === 'IMAGE' || type === 'GIF' || (mime || '').startsWith('image/')) {
    return <ImageIcon className={className} />
  }
  if (type === 'VIDEO' || (mime || '').startsWith('video/')) return <Video className={className} />
  if (type === 'AUDIO' || (mime || '').startsWith('audio/')) return <Music className={className} />
  return <FileText className={className} />
}

export async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    return true
  } catch {
    return false
  }
}

export async function apiJson(url: string, options?: RequestInit) {
  const res = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      ...(options?.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers || {}),
    },
  })
  let data: any = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const err: any = new Error(data?.error || `Request failed (${res.status})`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export function PendingClock({ className = 'h-3 w-3' }: { className?: string }) {
  return <Clock className={className} />
}
