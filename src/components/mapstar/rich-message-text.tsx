'use client'

import React from 'react'

/**
 * Shared WhatsApp-style rich text for chat messages:
 * - Detects http(s):// and www. links in plain text and renders them tappable.
 * - Highlights @mentions of group members.
 * - Exposes helpers so bubbles can offer "Copy link" actions.
 */

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi

function trimLink(raw: string): { url: string; trailing: string } {
  let url = raw
  let trailing = ''
  // Trailing sentence punctuation never belongs to the link.
  const punct = /[.,;:!?]+$/.exec(url)
  if (punct) {
    trailing = punct[0] + trailing
    url = url.slice(0, -punct[0].length)
  }
  // Strip unmatched closing brackets, e.g. "(see https://example.com)".
  let changed = true
  while (changed && url.length > 0) {
    changed = false
    const last = url[url.length - 1]
    if (last === ')' || last === ']' || last === '}') {
      const open = last === ')' ? '(' : last === ']' ? '[' : '{'
      const opens = url.split(open).length - 1
      const closes = url.split(last).length - 1
      if (closes > opens) {
        trailing = last + trailing
        url = url.slice(0, -1)
        changed = true
      }
    }
  }
  return { url, trailing }
}

export function normalizeLink(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`
}

/** Unique links found in a message body, cleaned of trailing punctuation. */
export function extractMessageLinks(text?: string | null): string[] {
  if (!text) return []
  const out: string[] = []
  const seen = new Set<string>()
  const re = new RegExp(URL_PATTERN.source, 'gi')
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const { url } = trimLink(match[0])
    if (url.length > 4 && !seen.has(url)) {
      seen.add(url)
      out.push(url)
    }
  }
  return out
}

export function linkHostLabel(url: string): string {
  try {
    const host = new URL(normalizeLink(url)).hostname.replace(/^www\./i, '')
    return host.length > 22 ? `${host.slice(0, 20)}…` : host
  } catch {
    return 'link'
  }
}

type Segment = { type: 'text' | 'link'; value: string }

function splitByLinks(text: string): Segment[] {
  const segments: Segment[] = []
  const re = new RegExp(URL_PATTERN.source, 'gi')
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const start = match.index
    const raw = match[0]
    const { url, trailing } = trimLink(raw)
    if (start > last) segments.push({ type: 'text', value: text.slice(last, start) })
    if (url.length > 4) {
      segments.push({ type: 'link', value: url })
      if (trailing) segments.push({ type: 'text', value: trailing })
    } else {
      segments.push({ type: 'text', value: raw })
    }
    last = start + raw.length
  }
  if (last < text.length) segments.push({ type: 'text', value: text.slice(last) })
  return segments
}

function MentionText({
  text,
  names,
  own,
}: {
  text: string
  names: string[]
  own: boolean
}) {
  if (!text) return null
  if (names.length === 0) return <>{text}</>
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(@(?:${names.map(escape).join('|')}))`, 'g')
  const parts = text.split(regex)
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span
            key={i}
            className={`font-bold rounded px-0.5 ${
              own ? 'bg-white/20 text-white' : 'bg-[#C9A227]/20 text-[#8a6d12]'
            }`}
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  )
}

export function RichMessageText({
  text,
  own = false,
  mentionNames = [],
  className = '',
  stopPropagation = true,
}: {
  text: string
  own?: boolean
  mentionNames?: string[]
  className?: string
  stopPropagation?: boolean
}) {
  const segments = React.useMemo(() => splitByLinks(text), [text])
  const names = React.useMemo(
    () =>
      Array.from(new Set(mentionNames.filter((n) => n && n.trim().length > 0))).sort(
        (a, b) => b.length - a.length
      ),
    [mentionNames]
  )
  if (segments.length === 0) return null
  return (
    <span className={className}>
      {segments.map((seg, i) =>
        seg.type === 'link' ? (
          <a
            key={`link-${i}`}
            href={normalizeLink(seg.value)}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(e) => {
              if (stopPropagation) e.stopPropagation()
            }}
            title={seg.value}
            className={`underline underline-offset-2 [overflow-wrap:anywhere] decoration-2 transition ${
              own
                ? 'text-white decoration-white/70 hover:decoration-white'
                : 'text-[#2A54BF] decoration-[#3B6FE0]/50 hover:decoration-[#3B6FE0]'
            }`}
          >
            {seg.value}
          </a>
        ) : (
          <MentionText key={`text-${i}`} text={seg.value} names={names} own={own} />
        )
      )}
    </span>
  )
}
