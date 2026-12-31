import crypto from 'node:crypto'

/**
 * Flutterwave v3 adapter for Mapstar tenancy escrow payments.
 *
 * Server-only: never import this module from a client component. The secret
 * key is read from FLUTTERWAVE_SECRET_KEY and is only ever sent to
 * https://api.flutterwave.com over HTTPS. Never log keys, request bodies,
 * webhook bodies, or raw provider error payloads from this module.
 *
 * Docs: https://developer.flutterwave.com/docs/collecting-payments/standard
 *       https://developer.flutterwave.com/docs/webhooks
 *       https://developer.flutterwave.com/docs/transactions/verify
 *       https://developer.flutterwave.com/docs/transactions/refund
 */

const FLUTTERWAVE_API_BASE = 'https://api.flutterwave.com/v3'
const REQUEST_TIMEOUT_MS = 20_000
const MIN_REFUND_NAIRA = 100

export interface FlutterwaveConfig {
  secretKey: string
  webhookSecret: string | null
}

export class FlutterwaveError extends Error {
  status: number
  /** True when we cannot know whether Flutterwave processed the request. */
  transient: boolean

  constructor(message: string, status = 0, transient?: boolean) {
    super(message)
    this.name = 'FlutterwaveError'
    this.status = status
    this.transient =
      typeof transient === 'boolean'
        ? transient
        : status === 0 || status === 408 || status === 429 || status >= 500
  }
}

function readEnv(name: string): string {
  const value = (process.env[name] || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim()
  if (!value) return ''
  if (
    value.includes('<<<') ||
    value.includes('[YOUR-') ||
    value.includes('<YOUR-') ||
    value === '""' ||
    value === "''"
  ) {
    return ''
  }
  return value
}

/** Returns provider config when the live secret key is present, else null. */
export function getFlutterwaveConfig(): FlutterwaveConfig | null {
  const primary = readEnv('FLUTTERWAVE_SECRET_KEY')
  const secondary = readEnv('FLW_SECRET_KEY')
  // Prefer a valid v3 FLWSECK key if one of the two env vars has a non-v3 or stale value
  const secretKey =
    (primary.startsWith('FLWSECK') ? primary : '') ||
    (secondary.startsWith('FLWSECK') ? secondary : '') ||
    primary ||
    secondary
  if (!secretKey) return null
  return {
    secretKey,
    webhookSecret: readEnv('FLUTTERWAVE_WEBHOOK_SECRET') || readEnv('FLW_SECRET_HASH') || null,
  }
}

export function getFlutterwaveWebhookSecret(): string | null {
  return readEnv('FLUTTERWAVE_WEBHOOK_SECRET') || null
}

export function isFlutterwaveConfigured(): boolean {
  return Boolean(getFlutterwaveConfig())
}

export function isFlutterwaveWebhookConfigured(): boolean {
  return Boolean(getFlutterwaveWebhookSecret())
}

async function flutterwaveFetch(
  path: string,
  config: FlutterwaveConfig,
  init: RequestInit,
  opts?: { baseUrl?: string; extraHeaders?: Record<string, string> }
): Promise<Record<string, any>> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(`${opts?.baseUrl || FLUTTERWAVE_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(opts?.extraHeaders || {}),
        ...(init.headers || {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    })

    let json: any = null
    try {
      const text = await res.text()
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }

    if (!res.ok) {
      const providerMessage =
        json && typeof json.message === 'string'
          ? json.message.trim().slice(0, 160)
          : `HTTP ${res.status}`
      throw new FlutterwaveError(
        providerMessage || `Flutterwave request failed (${res.status})`,
        res.status
      )
    }

    if (!json || typeof json !== 'object') {
      throw new FlutterwaveError('Flutterwave returned an invalid response', 502, false)
    }

    if (json.status !== undefined && json.status !== 'success') {
      const providerMessage =
        typeof json.message === 'string' && json.message.trim()
          ? json.message.trim().slice(0, 160)
          : 'Flutterwave request was not successful'
      throw new FlutterwaveError(providerMessage, 502, false)
    }

    return json as Record<string, any>
  } catch (err) {
    if (err instanceof FlutterwaveError) throw err
    // Network failure, abort/timeout, DNS etc. Do not attach the underlying
    // error object; keep logs free of request configuration.
    throw new FlutterwaveError('Flutterwave request timed out or was unreachable', 0, true)
  } finally {
    clearTimeout(timeout)
  }
}

function isSafeHttpsUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:') return null
    if (!url.hostname || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export interface CreateCheckoutInput {
  config: FlutterwaveConfig
  reference: string
  amountNaira: number
  currency?: string
  redirectUrl: string
  customer: {
    email: string
    name: string
    phone?: string | null
  }
  description?: string
  meta?: Record<string, string | number | boolean | null | undefined>
}

export interface CreateCheckoutResult {
  checkoutUrl: string
  reference: string
}

/**
 * POST /v3/payments — creates a Flutterwave Standard Checkout (hosted) link.
 * The amount/tx_ref come from our server-computed Payment record; the browser
 * never decides how much to pay.
 */
export async function createStandardCheckout(
  input: CreateCheckoutInput
): Promise<CreateCheckoutResult> {
  if (!input.reference || input.reference.length > 100) {
    throw new FlutterwaveError('Invalid payment reference', 400, false)
  }
  if (!Number.isInteger(input.amountNaira) || input.amountNaira <= 0) {
    throw new FlutterwaveError('Invalid payment amount', 400, false)
  }

  let redirectUrl: URL
  try {
    redirectUrl = new URL(input.redirectUrl)
  } catch {
    throw new FlutterwaveError('Invalid payment redirect URL', 400, false)
  }
  if (
    (redirectUrl.protocol !== 'https:' && redirectUrl.protocol !== 'http:') ||
    redirectUrl.username ||
    redirectUrl.password
  ) {
    throw new FlutterwaveError('Invalid payment redirect URL', 400, false)
  }

  const customer: Record<string, string> = {
    email: input.customer.email,
    name: input.customer.name || input.customer.email,
  }
  if (input.customer.phone) {
    customer.phonenumber = input.customer.phone
  }

  const payload: Record<string, unknown> = {
    tx_ref: input.reference,
    amount: input.amountNaira,
    currency: input.currency || 'NGN',
    redirect_url: redirectUrl.toString(),
    payment_options: 'card,banktransfer,ussd,account,mobilemoney',
    customer,
    customizations: {
      title: 'Mapstar Secure Escrow',
      description:
        input.description || 'Secure escrow payment held until handover is confirmed',
    },
  }
  if (input.meta) {
    payload.meta = input.meta
  }

  const json = await flutterwaveFetch('/payments', input.config, {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  const link = typeof json?.data?.link === 'string' ? json.data.link : ''
  const checkoutUrl = isSafeHttpsUrl(link)
  if (!checkoutUrl) {
    throw new FlutterwaveError('Flutterwave did not return a valid HTTPS checkout link', 502, false)
  }

  return { checkoutUrl, reference: input.reference }
}

export interface FlutterwaveTransaction {
  id: string
  txRef: string
  status: string
  amount: number
  currency: string
  createdAt: string | null
  // Provider fee fields (present on verified transactions): what Flutterwave
  // itself collected, recorded for admin cost tracking.
  appFee: number | null
  chargedAmount: number | null
  merchantFee: number | null
  paymentType: string | null
}

function normalizeTransaction(data: any): FlutterwaveTransaction {
  if (!data || typeof data !== 'object') {
    throw new FlutterwaveError('Flutterwave returned an invalid transaction record', 502, false)
  }
  const id =
    typeof data.id === 'number' || typeof data.id === 'string' ? String(data.id) : ''
  const txRef = typeof data.tx_ref === 'string' ? data.tx_ref : ''
  const status = typeof data.status === 'string' ? data.status : ''
  const amount = Number(data.amount)
  const currency = typeof data.currency === 'string' ? data.currency.toUpperCase() : ''
  if (!id || !txRef || !status || !currency || !Number.isFinite(amount)) {
    throw new FlutterwaveError('Flutterwave returned an incomplete transaction record', 502, false)
  }
  const numOrNull = (v: any) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return {
    id,
    txRef,
    status,
    amount,
    currency,
    createdAt: typeof data.created_at === 'string' ? data.created_at : null,
    appFee: numOrNull(data.app_fee),
    chargedAmount: numOrNull(data.charged_amount),
    merchantFee: numOrNull(data.merchant_fee),
    paymentType: typeof data.payment_type === 'string' ? data.payment_type : null,
  }
}

/** GET /v3/transactions/verify_by_reference?tx_ref=... */
export async function verifyTransactionByReference(
  config: FlutterwaveConfig,
  reference: string
): Promise<FlutterwaveTransaction> {
  if (!reference) {
    throw new FlutterwaveError('Invalid transaction reference', 400, false)
  }
  const json = await flutterwaveFetch(
    `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    config,
    { method: 'GET' }
  )
  return normalizeTransaction(json?.data)
}

/** GET /v3/transactions/{id}/verify */
export async function verifyTransactionById(
  config: FlutterwaveConfig,
  transactionId: string
): Promise<FlutterwaveTransaction> {
  if (!transactionId) {
    throw new FlutterwaveError('Invalid transaction id', 400, false)
  }
  const json = await flutterwaveFetch(
    `/transactions/${encodeURIComponent(transactionId)}/verify`,
    config,
    { method: 'GET' }
  )
  return normalizeTransaction(json?.data)
}

export interface RefundResult {
  providerRefundId: string | null
  status: string | null
}

/**
 * POST /v3/transactions/{id}/refund — full or partial refund.
 * Flutterwave minimum refund is NGN 100; partial refunds may need to be
 * enabled in the Flutterwave dashboard.
 */
export async function refundTransaction(
  config: FlutterwaveConfig,
  transactionId: string,
  amountNaira: number,
  comments: string
): Promise<RefundResult> {
  if (!transactionId) {
    throw new FlutterwaveError('Missing transaction id for refund', 400, false)
  }
  if (!Number.isInteger(amountNaira) || amountNaira < MIN_REFUND_NAIRA) {
    throw new FlutterwaveError(
      `Flutterwave refunds must be at least NGN ${MIN_REFUND_NAIRA}`,
      400,
      false
    )
  }

  const json = await flutterwaveFetch(
    `/transactions/${encodeURIComponent(transactionId)}/refund`,
    config,
    {
      method: 'POST',
      body: JSON.stringify({
        amount: amountNaira,
        comments: String(comments || 'Mapstar escrow refund').slice(0, 200),
      }),
    }
  )

  const data = json?.data
  let providerRefundId: string | null = null
  let status: string | null = null
  if (data && typeof data === 'object') {
    if (typeof data.id === 'number' || typeof data.id === 'string') {
      providerRefundId = String(data.id)
    } else if (typeof data.refund_id === 'string') {
      providerRefundId = data.refund_id
    }
    if (typeof data.status === 'string') status = data.status
  }
  return { providerRefundId, status }
}

export interface FlutterwaveTransferResult {
  id: string | null
  reference: string
  status: string
  amount: number | null
  fee: number | null
}

function normalizeTransfer(data: any, fallbackReference: string): FlutterwaveTransferResult {
  const d = data && typeof data === 'object' ? data : {}
  return {
    id: d.id !== undefined && d.id !== null ? String(d.id) : null,
    reference: typeof d.reference === 'string' && d.reference ? d.reference : fallbackReference,
    status: typeof d.status === 'string' ? d.status : '',
    amount: Number.isFinite(Number(d.amount)) ? Number(d.amount) : null,
    fee: d.fee !== undefined && d.fee !== null && Number.isFinite(Number(d.fee)) ? Number(d.fee) : null,
  }
}

/**
 * Transfer/service calls require Flutterwave IP whitelisting. Vercel
 * serverless egress IPs are dynamic, so when FLW_TRANSFER_PROXY_URL is set
 * (a fixed-IP relay, see scripts/flutterwave-relay.mjs), transfer calls
 * route through it with a shared-secret header; otherwise they call
 * Flutterwave directly (works when the calling IP is whitelisted, e.g.
 * Vercel Static Egress IPs).
 */
async function transferFetch(
  path: string,
  config: FlutterwaveConfig,
  init: RequestInit
): Promise<Record<string, any>> {
  const proxyUrl = (process.env.FLW_TRANSFER_PROXY_URL || '').trim().replace(/\/+$/, '')
  if (!proxyUrl) return flutterwaveFetch(path, config, init)
  return flutterwaveFetch(path, config, init, {
    baseUrl: proxyUrl,
    extraHeaders: {
      'x-mapstar-proxy-secret': (process.env.FLW_TRANSFER_PROXY_SECRET || '').trim(),
    },
  })
}

/**
 * GET /v3/transfers/fee — live fee quotation for an NGN bank transfer.
 * Fees are NEVER hardcoded: always quoted from Flutterwave at quote time.
 */
export async function getTransferFee(
  config: FlutterwaveConfig,
  amountNaira: number
): Promise<number> {
  const json = await transferFetch(
    `/transfers/fee?amount=${encodeURIComponent(String(amountNaira))}&currency=NGN&type=account`,
    config,
    { method: 'GET' }
  )
  const data: any = json?.data
  const entries = Array.isArray(data) ? data : data ? [data] : []
  const ngn = entries.find((e: any) => String(e?.currency || '').toUpperCase() === 'NGN') || entries[0]
  const fee = Number(ngn?.fee)
  if (!Number.isFinite(fee) || fee < 0) {
    throw new FlutterwaveError('Flutterwave returned an invalid transfer fee', 502, false)
  }
  return Math.round(fee)
}

/**
 * POST /v3/transfers — initiate an NGN bank transfer from the merchant's
 * Flutterwave balance. The caller-supplied `reference` is the idempotency
 * key: Flutterwave refuses a second transfer with the same reference, so
 * retries MUST reuse it.
 */
export async function initiateBankTransfer(
  config: FlutterwaveConfig,
  input: {
    amountNaira: number
    accountBank: string
    accountNumber: string
    reference: string
    narration?: string
    beneficiaryName?: string
    callbackUrl?: string
  }
): Promise<FlutterwaveTransferResult> {
  const json = await transferFetch('/transfers', config, {
    method: 'POST',
    body: JSON.stringify({
      account_bank: input.accountBank,
      account_number: input.accountNumber,
      amount: Math.round(input.amountNaira),
      currency: 'NGN',
      debit_currency: 'NGN',
      reference: input.reference,
      narration: (input.narration || 'Mapstar seller payout').slice(0, 100),
      ...(input.beneficiaryName ? { beneficiary_name: input.beneficiaryName } : {}),
      ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
    }),
  })
  return normalizeTransfer(json?.data, input.reference)
}

/** GET /v3/transfers/:id — status of a transfer by its numeric Flutterwave id. */
export async function getTransferById(
  config: FlutterwaveConfig,
  id: string
): Promise<FlutterwaveTransferResult> {
  const json = await transferFetch(
    `/transfers/${encodeURIComponent(id)}`,
    config,
    { method: 'GET' }
  )
  return normalizeTransfer(json?.data, '')
}

/** GET /v3/transfers?reference=… — lookup by our idempotency reference. */
export async function getTransferByReference(
  config: FlutterwaveConfig,
  reference: string
): Promise<FlutterwaveTransferResult | null> {
  const json = await transferFetch(
    `/transfers?reference=${encodeURIComponent(reference)}`,
    config,
    { method: 'GET' }
  )
  const arr = Array.isArray(json?.data) ? json.data : []
  if (!arr.length) return null
  return normalizeTransfer(arr[0], reference)
}

export interface FlutterwaveBalance {
  currency: string
  availableBalance: number | null
  ledgerBalance: number | null
}

/** GET /v3/balances — wallet balances across currencies (available + ledger). */
export async function getFlutterwaveBalances(
  config: FlutterwaveConfig
): Promise<FlutterwaveBalance[]> {
  const json = await flutterwaveFetch('/balances', config, { method: 'GET' })
  const data: any = json?.data
  const items = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : []
  const numOrNull = (v: any) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return items.map((b: any) => ({
    currency: typeof b?.currency === 'string' ? b.currency.toUpperCase() : 'NGN',
    availableBalance: numOrNull(b?.available_balance),
    ledgerBalance: numOrNull(b?.ledger_balance),
  }))
}

/** POST /v3/accounts/resolve — resolve an NGN account number to its holder name. */
export async function resolveBankAccount(
  config: FlutterwaveConfig,
  input: { accountNumber: string; accountBank: string }
): Promise<{ accountNumber: string; accountName: string; bankCode: string }> {
  const json = await flutterwaveFetch('/accounts/resolve', config, {
    method: 'POST',
    body: JSON.stringify({
      account_number: input.accountNumber,
      account_bank: input.accountBank,
    }),
  })
  const d: any = json?.data || {}
  const accountName = typeof d.account_name === 'string' ? d.account_name.trim() : ''
  if (!accountName) {
    throw new FlutterwaveError('Flutterwave could not resolve this account number', 502, false)
  }
  return {
    accountNumber: typeof d.account_number === 'string' ? d.account_number : input.accountNumber,
    accountName,
    bankCode: typeof d.bank_code === 'string' && d.bank_code ? d.bank_code : input.accountBank,
  }
}

/** GET /v3/banks/NG — Nigerian banks with their transfer codes. */
export async function listNigeriaBanks(
  config: FlutterwaveConfig
): Promise<Array<{ code: string; name: string }>> {
  const json = await flutterwaveFetch('/banks/NG', config, { method: 'GET' })
  const data: any = json?.data
  const items = Array.isArray(data) ? data : []
  return items
    .map((b: any) => ({
      code: b?.code !== undefined && b?.code !== null ? String(b.code) : '',
      name: typeof b?.name === 'string' ? b.name.trim() : '',
    }))
    .filter((b: { code: string; name: string }) => b.code && b.name)
}

/**
 * Flutterwave sends the configured Secret Hash verbatim in the `verif-hash`
 * header. Compare digests in constant time so the check is safe against
 * timing attacks and does not leak the secret length.
 */
export function verifyFlutterwaveWebhookSignature(input: {
  headerHash: string | null
  secret: string | null | undefined
}): boolean {
  const headerHash = (input.headerHash || '').trim()
  const secret = (input.secret || '').trim()
  if (!headerHash || !secret) return false
  const providedDigest = crypto.createHash('sha256').update(headerHash, 'utf8').digest()
  const expectedDigest = crypto.createHash('sha256').update(secret, 'utf8').digest()
  return crypto.timingSafeEqual(providedDigest, expectedDigest)
}
