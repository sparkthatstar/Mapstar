'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  KeyRound,
  Loader2,
  Mail,
  Lock,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react'
import Mapstar3DIcon from '@/components/mapstar/mapstar-3d-icon'
import MapstarWordmark from '@/components/mapstar/mapstar-wordmark'

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'success'>('request')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function requestCode(isResend = false) {
    setError(null)
    if (isResend) setResending(true)
    else setLoading(true)

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to send reset code')

      setNotice(
        data.message ||
          'If an account exists for that email, a 6-digit reset code has been sent. It expires in 10 minutes.'
      )
      setCooldown(60)
      setCode('')
      setStep('reset')
    } catch (err: any) {
      setError(err.message || 'Unable to request reset. Please try again.')
    } finally {
      setLoading(false)
      setResending(false)
    }
  }

  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault()
    await requestCode(false)
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit reset code from your email.')
      return
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: code.trim(), newPassword }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to reset password')

      setStep('success')
    } catch (err: any) {
      setError(err.message || 'Reset failed. Please check the code and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mapstar-ambient min-h-screen [padding-top:env(safe-area-inset-top)] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] flex flex-col justify-center py-12 sm:px-6 lg:px-8 transition-colors">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mb-4">
          <Link
            href="/login"
            className="inline-flex items-center text-xs text-[#5F7291] hover:text-[#3B6FE0] dark:text-[#93A7C4] dark:hover:text-[#7FA8FF] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to sign in
          </Link>
        </div>

        <div className="flex items-center justify-center gap-2 mb-2">
          <Mapstar3DIcon className="h-9 w-9 shrink-0" depth={6} />
          <MapstarWordmark tone="gold" className="h-10 w-auto" />
        </div>
        <div className="gold-rule mx-auto mt-3 w-28" />
        <h2 className="text-center text-xl font-bold tracking-tight text-[#0F1B2D] dark:text-white">
          Reset your password
        </h2>
        <p className="mt-1 text-center text-xs text-[#5F7291] dark:text-[#93A7C4]">
          Recover access to your Mapstar account via an emailed verification code.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="auth-card bg-white dark:bg-[#101A2B] py-8 px-4 sm:rounded-2xl sm:px-10">
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-950/40 p-3 text-xs dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {step === 'request' && (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div>
                <Label htmlFor="email" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                  Registered Email address
                </Label>
                <div className="mt-1 relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9 h-10 text-sm bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 btn-blue-luxe hover:brightness-105 font-semibold text-white shadow-md shadow-[#3B6FE0]/25 mt-2 cursor-pointer transition"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending Code…
                  </>
                ) : (
                  'Send Reset Code'
                )}
              </Button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              {notice && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800/60 dark:text-emerald-300">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <div className="flex-1 leading-snug">{notice}</div>
                  </div>
                </div>
              )}

              <div>
                <Label htmlFor="code" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                  6-Digit Verification Code
                </Label>
                <div className="mt-1 relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                  <Input
                    id="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    required
                    maxLength={6}
                    placeholder="000000"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="pl-9 h-10 text-sm font-mono tracking-widest bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="new-password" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                  New Password (min. 8 characters)
                </Label>
                <div className="mt-1 relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                  <Input
                    id="new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="pl-9 pr-10 h-10 text-sm bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="confirm-password" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                  Confirm New Password
                </Label>
                <div className="mt-1 relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                  <Input
                    id="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="pl-9 pr-10 h-10 text-sm bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 btn-blue-luxe hover:brightness-105 font-semibold text-white shadow-md shadow-[#3B6FE0]/25 mt-2 cursor-pointer transition"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving Password…
                  </>
                ) : (
                  'Update Password'
                )}
              </Button>

              <div className="flex items-center justify-center gap-1.5 text-xs text-[#5F7291] dark:text-[#93A7C4]">
                <span>Didn&apos;t get the code?</span>
                <button
                  type="button"
                  onClick={() => requestCode(true)}
                  disabled={resending || loading || cooldown > 0}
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
            </form>
          )}

          {step === 'success' && (
            <div className="text-center py-4 space-y-4">
              <div className="mx-auto h-12 w-12 rounded-full bg-amber-50 dark:bg-[#16233A] border border-amber-200 dark:border-[#223250] flex items-center justify-center">
                <CheckCircle2 className="h-7 w-7 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              </div>
              <h3 className="text-base font-bold text-[#0F1B2D] dark:text-white">
                Password Reset Successfully!
              </h3>
              <p className="text-xs text-[#5F7291] dark:text-[#93A7C4]">
                Your password has been changed and you are now signed in to your Mapstar account.
              </p>
              <Button
                asChild
                className="w-full h-10 btn-blue-luxe hover:brightness-105 text-white font-semibold cursor-pointer"
              >
                <Link href="/">Continue to Mapstar</Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
