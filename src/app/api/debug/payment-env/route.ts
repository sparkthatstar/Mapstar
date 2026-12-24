import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'

export const dynamic = 'force-dynamic'

// TEMPORARY diagnostic: returns only boolean presence and matching env NAMES
// (never values), locked to one known test account, to debug Vercel env scope.
export async function GET() {
  const user = await getUserSession().catch(() => null)
  if (!user || user.id !== 'cmxr3atkd0000js07mtbd21po') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const names = Object.keys(process.env)
    .filter((key) => /FLUTTER|APP_URL|^VERCEL_ENV$/i.test(key))
    .sort()
  return NextResponse.json({
    vercelEnv: process.env.VERCEL_ENV || null,
    exact: {
      FLUTTERWAVE_SECRET_KEY: Boolean((process.env.FLUTTERWAVE_SECRET_KEY || '').trim()),
      FLUTTERWAVE_WEBHOOK_SECRET: Boolean((process.env.FLUTTERWAVE_WEBHOOK_SECRET || '').trim()),
      NEXT_PUBLIC_APP_URL: Boolean((process.env.NEXT_PUBLIC_APP_URL || '').trim()),
    },
    matchingNames: names,
  })
}
