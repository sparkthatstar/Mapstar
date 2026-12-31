import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { getFlutterwaveConfig, resolveBankAccount } from '@/lib/payments/flutterwave'

export const dynamic = 'force-dynamic'

function maskAccount(accountNumber: string | null | undefined): string | null {
  if (!accountNumber) return null
  const digits = accountNumber.replace(/\s+/g, '')
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : '••••'
}

function bankView(u: any) {
  if (!u?.bankCode || !u?.bankAccountNumber) return null
  return {
    bankCode: u.bankCode,
    bankName: u.bankName || u.bankCode,
    accountName: u.bankAccountName || null,
    accountLast4: maskAccount(u.bankAccountNumber),
    verifiedAt: u.bankVerifiedAt ? new Date(u.bankVerifiedAt).toISOString() : null,
  }
}

export async function GET(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limit = await checkRateLimit(req, {
    prefix: 'bank-account-get',
    maxAttempts: 60,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }
  const dbUser = await db.user
    .findUnique({
      where: { id: user.id },
      select: {
        bankCode: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountName: true,
        bankVerifiedAt: true,
      },
    })
    .catch(() => null)
  return NextResponse.json({ ok: true, bank: bankView(dbUser) })
}

export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limit = await checkRateLimit(req, {
    prefix: 'bank-account-post',
    maxAttempts: 20,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }

  const body = await req.json().catch(() => ({}))
  const bankCode = typeof body?.bankCode === 'string' ? body.bankCode.trim() : ''
  const accountNumber =
    typeof body?.accountNumber === 'string' ? body.accountNumber.replace(/\s+/g, '') : ''
  const manualName =
    typeof body?.accountName === 'string' ? body.accountName.trim().slice(0, 120) : ''

  if (!bankCode || bankCode.length > 20) {
    return NextResponse.json({ error: 'Select your bank.' }, { status: 400 })
  }
  if (!/^\d{10}$/.test(accountNumber)) {
    return NextResponse.json(
      { error: 'Enter a valid 10-digit Nigerian bank account number.' },
      { status: 400 }
    )
  }

  let accountName = manualName
  let verifiedAt: Date | null = null
  const config = getFlutterwaveConfig()
  if (config) {
    try {
      const resolved = await resolveBankAccount(config, { accountNumber, accountBank: bankCode })
      accountName = resolved.accountName
      verifiedAt = new Date()
    } catch (err: any) {
      if (!manualName) {
        return NextResponse.json(
          {
            error:
              err?.message ||
              'We could not verify this account number with your bank. Check the number/bank or enter the account name manually.',
          },
          { status: 400 }
        )
      }
    }
  }

  const bankName =
    typeof body?.bankName === 'string' && body.bankName.trim()
      ? body.bankName.trim().slice(0, 120)
      : bankCode

  await db.user.update({
    where: { id: user.id },
    data: {
      bankCode,
      bankName,
      bankAccountNumber: accountNumber,
      bankAccountName: accountName || null,
      bankVerifiedAt: verifiedAt,
    } as any,
  })

  return NextResponse.json({
    ok: true,
    bank: bankView({
      bankCode,
      bankName,
      bankAccountNumber: accountNumber,
      bankAccountName: accountName || null,
      bankVerifiedAt: verifiedAt,
    }),
    message: verifiedAt
      ? 'Bank account verified and saved.'
      : 'Bank account saved. It will be verified with Flutterwave at payout time.',
  })
}

export async function DELETE(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limit = await checkRateLimit(req, {
    prefix: 'bank-account-delete',
    maxAttempts: 20,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }
  await db.user.update({
    where: { id: user.id },
    data: {
      bankCode: null,
      bankName: null,
      bankAccountNumber: null,
      bankAccountName: null,
      bankVerifiedAt: null,
    } as any,
  })
  return NextResponse.json({ ok: true, bank: null })
}
