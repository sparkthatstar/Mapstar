'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  LogIn,
  Loader2,
  Mail,
  Lock,
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
} from 'lucide-react'
import Mapstar3DIcon from '@/components/mapstar/mapstar-3d-icon'
import MapstarWordmark from '@/components/mapstar/mapstar-wordmark'
import AccountAppealPortal, { SanctionedUserInfo } from '@/components/mapstar/account-appeal-portal'
import EmailVerificationPanel from '@/components/mapstar/email-verification-panel'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sanctionedInfo, setSanctionedInfo] = useState<{
    user: SanctionedUserInfo
    appealToken: string
  } | null>(null)
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

      const data = await res.json()

      if (!res.ok) {
        if (data.accountSanctioned && data.sanctionedUser && data.appealToken) {
          setSanctionedInfo({
            user: data.sanctionedUser,
            appealToken: data.appealToken,
          })
          return
        }
        if (data.requiresEmailVerification && data.email) {
          setSanctionedInfo(null)
          setVerificationEmail(String(data.email))
          return
        }
        throw new Error(data.error || 'Invalid email or password')
      }

      router.push('/')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.')
    } finally {
      setLoading(false)
    }
  }

  function handleVerified() {
    router.push('/')
    router.refresh()
  }

  async function handleReinstatedSignIn() {
    if (!email || !password) {
      setSanctionedInfo(null)
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (res.ok) {
        router.push('/')
        router.refresh()
      } else {
        const data = await res.json().catch(() => ({}))
        setSanctionedInfo(null)
        if (data.requiresEmailVerification && data.email) {
          setVerificationEmail(String(data.email))
        }
      }
    } catch {
      setSanctionedInfo(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mapstar-ambient min-h-screen [padding-top:env(safe-area-inset-top)] bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] flex flex-col justify-center py-12 sm:px-6 lg:px-8 transition-colors">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Back to map link */}
        <div className="mb-4">
          <Link
            href="/"
            className="inline-flex items-center text-xs text-[#5F7291] hover:text-[#3B6FE0] dark:text-[#93A7C4] dark:hover:text-[#7FA8FF] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Mapstar
          </Link>
        </div>

        {/* Brand header */}
        <div className="flex items-center justify-center gap-2 mb-2">
          <Mapstar3DIcon className="h-9 w-9 shrink-0" depth={6} />
          <MapstarWordmark tone="gold" className="h-10 w-auto" />
        </div>
        <div className="gold-rule mx-auto mt-3 w-28" />
        <h2 className="text-center text-xl font-bold tracking-tight text-[#0F1B2D] dark:text-white">
          {verificationEmail ? 'Verify your email' : 'Sign in to your account'}
        </h2>
        <p className="mt-1 text-center text-xs text-[#5F7291] dark:text-[#93A7C4]">
          {verificationEmail ? (
            'Enter the one-time code we emailed you to finish signing in.'
          ) : (
            <>
              Or{' '}
              <Link href="/signup" className="font-semibold text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:hover:text-amber-200">
                create a new account
              </Link>
            </>
          )}
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="auth-card bg-white dark:bg-[#101A2B] py-8 px-4 sm:rounded-2xl sm:px-8">
          {sanctionedInfo ? (
            <AccountAppealPortal
              sanctionedUser={sanctionedInfo.user}
              appealToken={sanctionedInfo.appealToken}
              onBackToLogin={() => {
                setSanctionedInfo(null)
                setError(null)
              }}
              onReinstated={handleReinstatedSignIn}
            />
          ) : verificationEmail ? (
            <EmailVerificationPanel
              email={verificationEmail}
              onVerified={handleVerified}
              onBack={() => {
                setVerificationEmail(null)
                setPassword('')
                setError(null)
              }}
              backLabel="Back to sign in"
            />
          ) : (
          <>
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-950/40 p-3 text-xs dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label htmlFor="email" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                Email address
              </Label>
              <div className="mt-1 relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                <Input
                  id="email"
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 h-10 text-sm bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="block text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                  Password
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:hover:text-amber-200 hover:underline cursor-pointer"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="mt-1 relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F7291] dark:text-[#93A7C4]" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 pr-10 h-10 text-sm bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? (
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
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…
                </>
              ) : (
                <>
                  <LogIn className="mr-2 h-4 w-4" /> Sign in
                </>
              )}
            </Button>
          </form>
          </>
          )}
        </div>
      </div>
    </div>
  )
}

