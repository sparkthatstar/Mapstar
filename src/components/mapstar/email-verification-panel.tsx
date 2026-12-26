'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Loader2, MailCheck, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AuthedUser } from '@/lib/user-auth'

interface EmailVerificationPanelProps {
  email: string
  onVerified: (user: AuthedUser) => void
  onBack?: () => void
  backLabel?: string
  initialNotice?: string | null
  compact?: boolean
}

const INITIAL_COOLDOWN_SECONDS = 60

export default function EmailVerificationPanel({
  email,
  onVerified,
  onBack,
  backLabel = 'Use a different email',
  initialNotice,
  compact = false,
}: EmailVerificationPanelProps) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(initialNotice || null)
  const [cooldown, setCooldown] = useState(INITIAL_COOLDOWN_SECONDS)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit verification code from your email.')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Verification failed')
      if (!data.user) throw new Error('Verification failed')
      onVerified(data.user as AuthedUser)
    } catch (err: any) {
      setError(err?.message || 'Verification failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleResend() {
    if (cooldown > 0 || resending) return
    setError(null)
    setResending(true)
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not resend the verification code')
      setCooldown(
        typeof data.cooldownSeconds === 'number' && data.cooldownSeconds > 0
          ? data.cooldownSeconds
          : INITIAL_COOLDOWN_SECONDS
      )
      setMessage(
        data.message ||
          'If this email is awaiting verification, a new 6-digit code has been sent.'
      )
    } catch (err: any) {
      setError(err?.message || 'Could not resend the verification code.')
    } finally {
      setResending(false)
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="text-center">
        <div
          className={`mx-auto ${
            compact ? 'h-10 w-10' : 'h-12 w-12'
          } rounded-full bg-[#EEF4FF] dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center`}
        >
          <MailCheck
            className={`${compact ? 'h-5 w-5' : 'h-6 w-6'} text-[#3B6FE0] dark:text-[#7FA8FF]`}
          />
        </div>
        <h3
          className={`mt-3 font-bold text-[#0F1B2D] dark:text-white ${
            compact ? 'text-base' : 'text-lg'
          }`}
        >
          Verify your email
        </h3>
        <p
          className={`mt-1 text-[#5F7291] dark:text-[#93A7C4] ${
            compact ? 'text-[11px]' : 'text-xs'
          }`}
        >
          We sent a 6-digit code to{' '}
          <span className="font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] break-all">
            {email}
          </span>
          . It expires in 10 minutes.
        </p>
      </div>

      {initialNotice && !message && (
        <div className="flex items-start gap-2 rounded-lg border border-[#DCE7F7] bg-[#F6F9FF] p-2.5 text-xs text-[#3B6FE0] dark:border-[#223250] dark:bg-[#0B1220] dark:text-[#7FA8FF]">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1 leading-snug">{initialNotice}</div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
          <div className="flex-1 leading-snug">{error}</div>
        </div>
      )}

      {message && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1 leading-snug">{message}</div>
        </div>
      )}

      <form onSubmit={handleVerify} className={compact ? 'space-y-3' : 'space-y-4'}>
        <div className="space-y-1.5">
          <Label
            htmlFor={compact ? 'dialog-otp-code' : 'otp-code'}
            className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]"
          >
            6-digit verification code
          </Label>
          <div className="relative">
            <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
            <Input
              id={compact ? 'dialog-otp-code' : 'otp-code'}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              required
              autoFocus
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={`pl-9 h-11 text-center font-mono font-bold tracking-[0.5em] text-base bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB] ${
                compact ? 'h-10 text-sm' : ''
              }`}
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className={`w-full btn-blue-luxe hover:brightness-105 font-semibold text-white shadow-md shadow-[#3B6FE0]/25 cursor-pointer transition ${
            compact ? 'h-9 text-xs' : 'h-10 text-sm'
          }`}
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying…
            </>
          ) : (
            'Verify email'
          )}
        </Button>
      </form>

      <div className="flex items-center justify-center gap-1.5 text-xs text-[#5F7291] dark:text-[#93A7C4]">
        <span>Didn&apos;t get the code?</span>
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
          className="inline-flex items-center gap-1 font-semibold text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:hover:text-amber-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {resending ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" /> Sending…
            </>
          ) : cooldown > 0 ? (
            `Resend in ${cooldown}s`
          ) : (
            <>
              <RefreshCw className="h-3 w-3" /> Resend code
            </>
          )}
        </button>
      </div>

      {onBack && (
        <div className="pt-1 border-t border-[#EDF3FD] dark:border-[#223250]">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center text-xs font-medium text-[#5F7291] hover:text-[#3B6FE0] dark:text-[#93A7C4] dark:hover:text-[#7FA8FF] transition cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> {backLabel}
          </button>
        </div>
      )}
    </div>
  )
}
