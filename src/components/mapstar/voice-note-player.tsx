'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

const VOICE_PLAY_EVENT = 'mapstar:voicenote-play'
const BAR_COUNT = 38

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const total = Math.floor(sec)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function buildWaveformBars(seedSource: string): number[] {
  let hash = 2166136261
  for (let i = 0; i < seedSource.length; i++) {
    hash ^= seedSource.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < BAR_COUNT; i++) {
    hash ^= hash << 13
    hash ^= hash >>> 17
    hash ^= hash << 5
    const normalized = (Math.abs(hash) % 72) + 24 // 24%..95% height
    bars.push(normalized)
  }
  return bars
}

interface VoiceNotePlayerProps {
  src: string
  durationSec?: number | null
  own?: boolean
}

/**
 * VoiceNotePlayer
 *
 * WhatsApp-style voice note player with play/pause triangle button,
 * interactive waveform + scrubber dot, and live elapsed/total duration.
 */
export default function VoiceNotePlayer({
  src,
  durationSec,
  own = false,
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const waveformRef = useRef<HTMLDivElement | null>(null)
  const instanceIdRef = useRef(`vn-${Math.random().toString(36).slice(2, 10)}`)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState<number>(
    durationSec && durationSec > 0 ? durationSec : 0
  )

  const bars = useMemo(() => buildWaveformBars(src || 'voice-note'), [src])

  useEffect(() => {
    if (durationSec && durationSec > 0 && duration === 0) {
      setDuration(durationSec)
    }
  }, [durationSec, duration])

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string }>).detail
      if (detail?.id && detail.id !== instanceIdRef.current && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause()
        setPlaying(false)
      }
    }
    window.addEventListener(VOICE_PLAY_EVENT, onOtherPlay)
    return () => {
      window.removeEventListener(VOICE_PLAY_EVENT, onOtherPlay)
    }
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration)
      }
    }
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0)
    }
    const onEnded = () => {
      setPlaying(false)
      setCurrentTime(0)
      audio.currentTime = 0
    }
    const onPause = () => setPlaying(false)
    const onPlay = () => setPlaying(true)

    audio.addEventListener('loadedmetadata', onLoadedMetadata)
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
    }
  }, [src])

  const togglePlay = async () => {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
      setPlaying(false)
    } else {
      window.dispatchEvent(
        new CustomEvent(VOICE_PLAY_EVENT, { detail: { id: instanceIdRef.current } })
      )
      try {
        await audio.play()
        setPlaying(true)
      } catch {
        setPlaying(false)
      }
    }
  }

  const seekToClientX = (clientX: number) => {
    const el = waveformRef.current
    const audio = audioRef.current
    if (!el || !audio) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration
    if (total > 0) {
      audio.currentTime = ratio * total
      setCurrentTime(ratio * total)
    }
  }

  const effectiveDuration = duration > 0 ? duration : 1
  const progress = Math.min(1, Math.max(0, currentTime / effectiveDuration))
  const displayTime = playing || currentTime > 0 ? currentTime : duration

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[240px] max-w-full py-0.5 select-none">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      {/* Play / Pause Triangle Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          void togglePlay()
        }}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
          own
            ? 'text-white hover:bg-white/15'
            : 'text-[#4F627D] hover:bg-[#E7EFFC]'
        }`}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current ml-0.5">
            <path d="M8 5.14v14l11-7-11-7z" />
          </svg>
        )}
      </button>

      {/* Waveform + Scrubber Dot + Duration */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          ref={waveformRef}
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation()
            seekToClientX(e.clientX)
          }}
          onTouchStart={(e) => {
            if (e.touches[0]) seekToClientX(e.touches[0].clientX)
          }}
          onTouchMove={(e) => {
            if (e.touches[0]) seekToClientX(e.touches[0].clientX)
          }}
          className="relative h-6 flex items-center gap-[2px] cursor-pointer touch-none"
        >
          {/* Scrubber Dot */}
          <span
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full shadow-xs pointer-events-none transition-[left] duration-75 ${
              own ? 'bg-white' : 'bg-[#4F627D]'
            }`}
            style={{ left: `${progress * 100}%` }}
          />

          {/* Vertical Waveform Bars */}
          {bars.map((heightPct, idx) => {
            const barRatio = idx / (BAR_COUNT - 1)
            const played = barRatio <= progress && (playing || currentTime > 0)
            return (
              <span
                key={idx}
                className={`flex-1 rounded-full transition-colors ${
                  played
                    ? own
                      ? 'bg-white'
                      : 'bg-[#3B6FE0]'
                    : own
                    ? 'bg-white/45'
                    : 'bg-[#93A4BE]/55'
                }`}
                style={{ height: `${heightPct}%`, minWidth: '2px' }}
              />
            )
          })}
        </div>

        <div
          className={`text-[10.5px] font-medium tabular-nums leading-none ${
            own ? 'text-white/80' : 'text-[#5F7291]'
          }`}
        >
          {formatSeconds(displayTime)}
        </div>
      </div>
    </div>
  )
}
