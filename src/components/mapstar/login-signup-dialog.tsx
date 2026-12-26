'use client'

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  LogIn,
  UserPlus,
  Loader2,
  Mail,
  Lock,
  User,
  Phone,
  AlertCircle,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react'
import MapstarAppIcon from '@/components/mapstar/app-icon'
import MapstarWordmark from '@/components/mapstar/mapstar-wordmark'
import AccountAppealPortal, { SanctionedUserInfo } from '@/components/mapstar/account-appeal-portal'
import EmailVerificationPanel from '@/components/mapstar/email-verification-panel'
import type { AuthedUser } from '@/lib/user-auth'

export type { AuthedUser }

interface LoginSignupDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultMode?: 'login' | 'signup'
  onAuthed: (user: AuthedUser) => void
}

export default function LoginSignupDialog({
  open,
  onOpenChange,
  defaultMode = 'login',
  onAuthed,
}: LoginSignupDialogProps) {
  const [tab, setTab] = useState<'login' | 'signup' | 'forgot'>(defaultMode)

  // Login form state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Signup form state
  const [signupName, setSignupName] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupPassword, setSignupPassword] = useState('')

  // Forgot password form state
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request')
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotCode, setForgotCode] = useState('')
  const [forgotNewPass, setForgotNewPass] = useState('')

  // Email OTP verification state (signup verification or unverified login)
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null)

  // Password visibility states
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [showSignupPassword, setShowSignupPassword] = useState(false)
  const [showForgotNewPass, setShowForgotNewPass] = useState(false)

  // Feedback states
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  // Sanctioned account appeal state
  const [sanctionedInfo, setSanctionedInfo] = useState<{
    user: SanctionedUserInfo
    appealToken: string
  } | null>(null)

  useEffect(() => {
    if (open) {
      setTab(defaultMode)
      setError(null)
      setSuccessMessage(null)
      setSanctionedInfo(null)
      setVerificationEmail(null)
    }
  }, [open, defaultMode])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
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
          setVerificationEmail(String(data.email))
          setError(null)
          return
        }
        throw new Error(data.error || 'Login failed')
      }

      onAuthed(data.user)
      onOpenChange(false)
      setLoginEmail('')
      setLoginPassword('')
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.')
    } finally {
      setLoading(false)
    }
  }

  async function handleReinstatedSignIn() {
    if (!loginEmail || !loginPassword) {
      setSanctionedInfo(null)
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      })
      const data = await res.json()
      if (res.ok && data.user) {
        onAuthed(data.user)
        onOpenChange(false)
        setSanctionedInfo(null)
        setLoginEmail('')
        setLoginPassword('')
      } else {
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

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (signupPassword.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }

    setLoading(true)

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: signupName,
          email: signupEmail,
          phone: signupPhone,
          password: signupPassword,
          role: 'MEMBER',
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Signup failed')

      if (data.requiresEmailVerification && data.email) {
        setVerificationEmail(String(data.email))
        setError(null)
        setSignupPassword('')
        return
      }

      if (data.user) {
        onAuthed(data.user)
        onOpenChange(false)
        setSignupName('')
        setSignupEmail('')
        setSignupPhone('')
        setSignupPassword('')
        return
      }

      throw new Error('Verification email could not be sent. Please try again.')
    } catch (err: any) {
      setError(err.message || 'Signup failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function requestResetCode(e?: React.FormEvent) {
    e?.preventDefault()
    setError(null)
    setSuccessMessage(null)
    setLoading(true)

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to request reset code')

      setSuccessMessage(
        data.message ||
          'If an account exists for that email, a 6-digit reset code has been sent. It expires in 10 minutes.'
      )
      setForgotCode('')
      setForgotStep('reset')
    } catch (err: any) {
      setError(err.message || 'Could not send recovery code.')
    } finally {
      setLoading(false)
    }
  }

  async function handleRequestResetCode(e: React.FormEvent) {
    await requestResetCode(e)
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccessMessage(null)

    if (forgotNewPass.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }

    setLoading(true)

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail,
          code: forgotCode,
          newPassword: forgotNewPass,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to reset password')

      onAuthed(data.user)
      onOpenChange(false)
      setForgotStep('request')
      setForgotEmail('')
      setForgotCode('')
      setForgotNewPass('')
    } catch (err: any) {
      setError(err.message || 'Password reset failed. Please check the code.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px] p-0 overflow-hidden bg-white dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] shadow-2xl z-[9999] transition-colors">
        {/* Brand Header Banner */}
        <div className="bg-gradient-to-r from-[#1B2B45] via-[#223250] to-[#14213A] px-6 py-5 text-white border-b border-[#223250]">
          <div className="flex items-center gap-2 mb-1.5">
            <MapstarAppIcon className="h-7 w-7 shadow-sm" />
            <MapstarWordmark className="h-7 w-auto" />
          </div>

          <DialogTitle className="text-xl font-semibold text-white">
            {sanctionedInfo
              ? 'Account Sanction & Appeal'
              : verificationEmail
              ? 'Verify Your Email'
              : tab === 'login'
              ? 'Welcome Back'
              : tab === 'signup'
              ? 'Create an Account'
              : 'Reset Password'}
          </DialogTitle>
          <DialogDescription className="text-amber-100/80 text-xs mt-1">
            {sanctionedInfo
              ? 'Submit an appeal to Star Power or view responses from Mapstar Trust & Safety.'
              : verificationEmail
              ? 'Enter the 6-digit one-time code we emailed you to continue.'
              : tab === 'login'
              ? 'Sign in to access verified lodge listings and saved searches.'
              : tab === 'signup'
              ? 'Join Mapstar to find or list verified lodges across Imo & Enugu.'
              : 'Recover access to your Mapstar account via an emailed verification code.'}
          </DialogDescription>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {sanctionedInfo ? (
            <AccountAppealPortal
              sanctionedUser={sanctionedInfo.user}
              appealToken={sanctionedInfo.appealToken}
              onBackToLogin={() => {
                setSanctionedInfo(null)
                setError(null)
              }}
              onReinstated={handleReinstatedSignIn}
              compact
            />
          ) : verificationEmail ? (
            <EmailVerificationPanel
              email={verificationEmail}
              onVerified={(user) => {
                onAuthed(user)
                onOpenChange(false)
                setVerificationEmail(null)
                setLoginEmail('')
                setLoginPassword('')
                setSignupName('')
                setSignupEmail('')
                setSignupPhone('')
                setSignupPassword('')
              }}
              onBack={() => {
                setVerificationEmail(null)
                setError(null)
                setSuccessMessage(null)
              }}
              backLabel={tab === 'signup' ? 'Back to sign up' : 'Back to log in'}
              compact
            />
          ) : tab !== 'forgot' ? (
            <Tabs value={tab} onValueChange={(v) => { setTab(v as 'login' | 'signup'); setError(null) }} className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4 bg-[#F6F9FF] dark:bg-[#0B1220] p-1 border border-[#DCE7F7] dark:border-[#223250] rounded-lg">
                <TabsTrigger value="login" className="text-xs data-[state=active]:bg-[#3B6FE0] data-[state=active]:text-white dark:data-[state=active]:bg-[#2E5CCB] text-[#5F7291] dark:text-[#93A7C4] cursor-pointer">
                  <LogIn className="h-3.5 w-3.5 mr-1.5" /> Log in
                </TabsTrigger>
                <TabsTrigger value="signup" className="text-xs data-[state=active]:bg-[#3B6FE0] data-[state=active]:text-white dark:data-[state=active]:bg-[#2E5CCB] text-[#5F7291] dark:text-[#93A7C4] cursor-pointer">
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Sign up
                </TabsTrigger>
              </TabsList>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-950/40 p-2.5 text-xs dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
                  <div className="flex-1 leading-snug">{error}</div>
                </div>
              )}

              {/* LOGIN TAB */}
              <TabsContent value="login" className="space-y-4 m-0">
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      Email address
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="login-email"
                        type="email"
                        required
                        placeholder="name@example.com"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="pl-9 h-9 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login-password" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Password
                      </Label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(loginEmail)
                          setForgotStep('request')
                          setSuccessMessage(null)
                          setTab('forgot')
                          setError(null)
                        }}
                        className="text-[11px] text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:hover:text-amber-200 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="pl-9 pr-9 h-9 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        tabIndex={-1}
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-9 btn-blue-luxe hover:brightness-105 text-xs font-semibold text-white shadow-md shadow-[#3B6FE0]/25 mt-1 cursor-pointer transition"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Logging in…
                      </>
                    ) : (
                      <>
                        <LogIn className="mr-2 h-3.5 w-3.5" /> Log in
                      </>
                    )}
                  </Button>
                </form>
              </TabsContent>

              {/* SIGNUP TAB */}
              <TabsContent value="signup" className="space-y-3.5 m-0">
                <form onSubmit={handleSignup} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="signup-name" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      Full Name
                    </Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="signup-name"
                        required
                        placeholder="e.g. Obinna Nwosu"
                        value={signupName}
                        onChange={(e) => setSignupName(e.target.value)}
                        className="pl-9 h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="signup-email" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Email
                      </Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                        <Input
                          id="signup-email"
                          type="email"
                          required
                          placeholder="you@email.com"
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          className="pl-9 h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="signup-phone" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Phone Number
                      </Label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                        <Input
                          id="signup-phone"
                          type="tel"
                          placeholder="0803 123 4567"
                          value={signupPhone}
                          onChange={(e) => setSignupPhone(e.target.value)}
                          className="pl-9 h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="signup-password" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      Password (min. 8 characters)
                    </Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="signup-password"
                        type={showSignupPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="••••••••"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        className="pl-9 pr-9 h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                        aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                        tabIndex={-1}
                      >
                        {showSignupPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-9 btn-blue-luxe hover:brightness-105 text-xs font-semibold text-white shadow-md shadow-[#3B6FE0]/25 mt-1 cursor-pointer transition"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Creating Account…
                      </>
                    ) : (
                      <>
                        <UserPlus className="mr-2 h-3.5 w-3.5" /> Create Account
                      </>
                    )}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          ) : (
            /* FORGOT PASSWORD VIEW */
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#DCE7F7] dark:border-[#223250]">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login')
                    setError(null)
                    setSuccessMessage(null)
                  }}
                  className="inline-flex items-center text-xs font-medium text-[#5F7291] hover:text-[#3B6FE0] dark:text-[#93A7C4] dark:hover:text-[#7FA8FF] transition cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Log in
                </button>
                <span className="text-[11px] font-semibold text-[#3B6FE0] dark:text-[#7FA8FF]">
                  Step {forgotStep === 'request' ? '1: Verify Email' : '2: New Password'}
                </span>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
                  <div className="flex-1 leading-snug">{error}</div>
                </div>
              )}

              {successMessage && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-[#223250] dark:bg-[#16233A] dark:text-amber-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3B6FE0] dark:text-[#7FA8FF] mt-0.5" />
                  <div className="flex-1 leading-snug">{successMessage}</div>
                </div>
              )}

              {forgotStep === 'request' ? (
                <form onSubmit={handleRequestResetCode} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="forgot-email" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      Registered Email Address
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="forgot-email"
                        type="email"
                        required
                        placeholder="name@example.com"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        className="pl-9 h-9 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-9 btn-blue-luxe hover:brightness-105 text-xs font-semibold text-white shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Sending Code…
                      </>
                    ) : (
                      'Send Recovery Code'
                    )}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="forgot-code" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      6-Digit Recovery Code
                    </Label>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="forgot-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]*"
                        required
                        maxLength={6}
                        placeholder="000000"
                        value={forgotCode}
                        onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="pl-9 h-9 text-xs font-mono tracking-widest bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => requestResetCode()}
                      disabled={loading}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B6FE0] hover:text-[#A9821A] dark:text-[#7FA8FF] dark:hover:text-amber-200 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" /> Resend code
                    </button>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="forgot-new-pass" className="text-xs font-medium text-[#0F1B2D] dark:text-[#EAF2FF]">
                      New Password (min. 8 characters)
                    </Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291] dark:text-[#93A7C4]" />
                      <Input
                        id="forgot-new-pass"
                        type={showForgotNewPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="••••••••"
                        value={forgotNewPass}
                        onChange={(e) => setForgotNewPass(e.target.value)}
                        className="pl-9 pr-9 h-9 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPass((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F7291] hover:text-[#0F1B2D] dark:text-[#93A7C4] dark:hover:text-[#EAF2FF] p-1 rounded-md transition focus:outline-none cursor-pointer"
                        aria-label={showForgotNewPass ? 'Hide password' : 'Show password'}
                        tabIndex={-1}
                      >
                        {showForgotNewPass ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-9 btn-blue-luxe hover:brightness-105 text-xs font-semibold text-white shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Resetting…
                      </>
                    ) : (
                      'Save New Password & Sign in'
                    )}
                  </Button>
                </form>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

