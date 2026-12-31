/**
 * Finance ledger math tests (pure functions only — no DB required).
 * Run: node scripts/test-finance-ledger.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ts = (await import('typescript')).default
const src = fs.readFileSync(
  new URL('../src/lib/finance/journal-math.ts', import.meta.url),
  'utf8'
)
const out = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const tmp = path.join(os.tmpdir(), `journal-math-test-${Date.now()}.mjs`)
fs.writeFileSync(tmp, out)
const m = await import(pathToFileURL(tmp).href)

let passed = 0
function check(name, fn) {
  fn()
  passed += 1
  console.log(`ok - ${name}`)
}
function assertEq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`)
  }
}
function assertThrows(name, fn) {
  let threw = false
  try {
    fn()
  } catch {
    threw = true
  }
  if (!threw) throw new Error(`${name}: expected throw`)
}

const A = m.LEDGER_ACCOUNTS

check('balanced payment allocation journal validates', () => {
  const lines = m.validateBalanced([
    { account: A.FLW_COLLECTION, debitNaira: 200000 },
    { account: A.PENDING_SELLER, ownerUserId: 'seller1', creditNaira: 180000 },
    { account: A.COMMISSION_REVENUE, creditNaira: 20000 },
  ])
  assertEq(lines.length, 3, 'line count')
})

check('unbalanced journal is rejected', () => {
  assertThrows('unbalanced', () =>
    m.validateBalanced([
      { account: A.FLW_COLLECTION, debitNaira: 200000 },
      { account: A.COMMISSION_REVENUE, creditNaira: 199999 },
    ])
  )
})

check('two-sided line is rejected', () => {
  assertThrows('two-sided', () =>
    m.validateBalanced([
      { account: A.FLW_COLLECTION, debitNaira: 100, creditNaira: 100 },
      { account: A.COMMISSION_REVENUE, creditNaira: 100 },
    ])
  )
})

check('zero lines are filtered before balancing', () => {
  const lines = m.validateBalanced([
    { account: A.FLW_PAYOUT, debitNaira: 5000 },
    { account: A.WITHDRAWAL_FEES, debitNaira: 0 },
    { account: A.PAYOUT_CLEARING, creditNaira: 5000 },
  ])
  assertEq(lines.length, 2, 'filtered lines')
})

check('provider fee: percent + fixed with cap', () => {
  const rate = { percent: 1.4, fixedNaira: 100, capNaira: 2000 }
  assertEq(m.computeFeeFromRate(rate, 10000), 240, '10k fee')
  assertEq(m.computeFeeFromRate(rate, 200000), 2000, '200k fee capped')
  assertEq(m.computeFeeFromRate({ percent: 2, fixedNaira: 0, capNaira: 0 }, 50000), 1000, 'mapstar 2%')
  assertEq(m.computeFeeFromRate(undefined, 50000), 0, 'no rate')
  assertEq(m.computeFeeFromRate(rate, 0), 0, 'zero amount')
})

check('Speed Up satisfies pending exactly once (no double-pay)', () => {
  // Payment allocation: ₦100,000 pending to seller.
  const lines = [
    { account: A.FLW_COLLECTION, debitNaira: 100000, creditNaira: 0 },
    { account: A.PENDING_SELLER, debitNaira: 0, creditNaira: 100000 },
    // Speed Up reserve (advance funded by Mapstar): Dr advances / Cr clearing
    { account: A.SELLER_ADVANCES, debitNaira: 60000, creditNaira: 0 },
    { account: A.PAYOUT_CLEARING, debitNaira: 0, creditNaira: 60000 },
    // Satisfaction: Dr pending / Cr advances
    { account: A.PENDING_SELLER, debitNaira: 60000, creditNaira: 0 },
    { account: A.SELLER_ADVANCES, debitNaira: 0, creditNaira: 60000 },
  ]
  const balances = m.summarizeLines(lines)
  const pendingCredit = -(balances.get(A.PENDING_SELLER)?.netDebit ?? 0)
  const advancesNet = balances.get(A.SELLER_ADVANCES)?.netDebit ?? 0
  assertEq(pendingCredit, 40000, 'remaining pending after advance')
  assertEq(advancesNet, 0, 'advances outstanding after satisfaction')
})

check('withdrawal reserve + failure restores entitlement', () => {
  const lines = [
    // initial available credit
    { account: A.AVAILABLE_SELLER, debitNaira: 0, creditNaira: 50000 },
    // reserve
    { account: A.AVAILABLE_SELLER, debitNaira: 50000, creditNaira: 0 },
    { account: A.PAYOUT_CLEARING, debitNaira: 0, creditNaira: 50000 },
    // failure restore
    { account: A.PAYOUT_CLEARING, debitNaira: 50000, creditNaira: 0 },
    { account: A.AVAILABLE_SELLER, debitNaira: 0, creditNaira: 50000 },
  ]
  const balances = m.summarizeLines(lines)
  assertEq(-(balances.get(A.AVAILABLE_SELLER)?.netDebit ?? 0), 50000, 'available restored')
  assertEq(balances.get(A.PAYOUT_CLEARING)?.netDebit ?? 0, 0, 'clearing back to zero')
})

console.log(`\n${passed} finance ledger tests passed`)
