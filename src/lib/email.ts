import nodemailer from 'nodemailer'
import { Resend } from 'resend'

export interface SendEmailOptions {
  to: string | string[]
  subject: string
  body: string
  html?: string
  replyTo?: string
}

export interface SendEmailResult {
  success: boolean
  id?: string
  transport?: 'smtp' | 'resend' | 'dev'
  error?: string
}

function cleanHeader(value: string): string {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim()
}

/**
 * Reads an environment variable, trims surrounding whitespace and strips a
 * single matching pair of wrapping quotes (a common dashboard paste mistake).
 * Values are never logged.
 */
function readEnv(name: string): string {
  const raw = (process.env[name] || '').trim()
  if (raw.length >= 2) {
    const first = raw[0]
    const last = raw[raw.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return raw.slice(1, -1).trim()
    }
  }
  return raw
}

function extractAddress(value: string): string {
  const cleaned = cleanHeader(value)
  const angle = cleaned.match(/<([^<>]+)>/)
  return (angle ? angle[1] : cleaned).trim()
}

function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function normalizeRecipients(to: string | string[]): string[] {
  const list = Array.isArray(to) ? to : [to]
  return list
    .map((value) => cleanHeader(value))
    .map((value) => value.replace(/^.*<([^>]+)>.*$/, '$1').trim())
    .filter((value) => value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
}

function smtpUser(): string {
  return readEnv('SMTP_USER') || readEnv('EMAIL_USER') || readEnv('GMAIL_USER')
}

function smtpPass(): string {
  return readEnv('SMTP_PASS') || readEnv('EMAIL_PASS') || readEnv('GMAIL_APP_PASSWORD')
}

function smtpHost(): string {
  const explicit = readEnv('SMTP_HOST') || readEnv('EMAIL_HOST') || readEnv('MAIL_HOST')
  if (explicit) return explicit
  const user = smtpUser().toLowerCase()
  if (user.endsWith('@gmail.com') || user.endsWith('@googlemail.com')) {
    return 'smtp.gmail.com'
  }
  return ''
}

export function isSmtpConfigured(): boolean {
  return Boolean(smtpHost())
}

function smtpPort(): number {
  const parsed = Number(readEnv('SMTP_PORT'))
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) return Math.floor(parsed)
  return 587
}

function smtpSecure(port: number): boolean {
  const raw = readEnv('SMTP_SECURE').toLowerCase()
  if (raw === 'true' || raw === '1' || raw === 'yes') return true
  if (raw === 'false' || raw === '0' || raw === 'no') return false
  return port === 465
}

function smtpRequireTls(secure: boolean): boolean {
  // STARTTLS is required by default on non-implicit-TLS connections. Local
  // test SMTP servers without TLS must explicitly set SMTP_REQUIRE_TLS=false.
  if (secure) return false
  return readEnv('SMTP_REQUIRE_TLS').toLowerCase() !== 'false'
}

function formatFrom(raw: string, fallbackEmail?: string): string {
  const cleaned = cleanHeader(raw)
  if (cleaned) {
    // Already in "Name <email>" form.
    if (cleaned.includes('<') && cleaned.includes('>')) return cleaned
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return `Mapstar <${cleaned}>`
    return cleaned
  }
  if (fallbackEmail) return `Mapstar <${fallbackEmail}>`
  return 'Mapstar <no-reply@mapstar.local>'
}

function smtpFrom(): string {
  const from =
    readEnv('SMTP_FROM') ||
    readEnv('EMAIL_FROM') ||
    readEnv('MAPSTAR_FROM_EMAIL') ||
    smtpUser()
  return formatFrom(from, smtpUser())
}

/**
 * Sends a transactional email.
 *
 * Transport priority (each configured transport is tried in turn; failures
 * fall through to the next instead of aborting delivery):
 *   1. SMTP — configured via SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER,
 *      SMTP_PASS, SMTP_FROM (recommended for OTP verification), plus an
 *      optional secondary SMTP account (SMTP_FALLBACK_*).
 *   2. Resend — tried whenever RESEND_API_KEY is set and SMTP delivery
 *      failed (or SMTP is not configured at all).
 *   3. Dev console log — only outside production when no transport is set.
 *
 * Secrets are read from the environment only and never logged.
 */
export async function sendEmail({
  to,
  subject,
  body,
  html,
  replyTo,
}: SendEmailOptions): Promise<SendEmailResult> {
  const recipients = normalizeRecipients(to)
  if (recipients.length === 0) {
    throw new Error('A valid recipient email address is required.')
  }

  const cleanSubject = cleanHeader(subject)
  if (!cleanSubject) {
    throw new Error('An email subject is required.')
  }
  const cleanReplyTo = replyTo ? cleanHeader(replyTo) : undefined
  const safeHtml = html || body.replace(/\n/g, '<br/>')

  let smtpFailure: string | null = null
  let resendFailure: string | null = null

  // 1. SMTP transport (nodemailer) with optional secondary fallback SMTP (e.g. backup Gmail)
  if (isSmtpConfigured()) {
    const primaryConfig = {
      host: smtpHost(),
      port: smtpPort(),
      secure: smtpSecure(smtpPort()),
      user: smtpUser(),
      pass: smtpPass(),
      from: smtpFrom(),
    }

    const fallbackUser = readEnv('SMTP_FALLBACK_USER') || readEnv('GMAIL_FALLBACK_USER')
    const fallbackPass = readEnv('SMTP_FALLBACK_PASS') || readEnv('GMAIL_FALLBACK_APP_PASSWORD')
    const explicitFallbackHost = readEnv('SMTP_FALLBACK_HOST')
    const fallbackHost =
      explicitFallbackHost ||
      (fallbackUser.toLowerCase().endsWith('@gmail.com') || fallbackUser.toLowerCase().endsWith('@googlemail.com')
        ? 'smtp.gmail.com'
        : '')
    const fallbackPortRaw = Number(readEnv('SMTP_FALLBACK_PORT'))
    const fallbackPort =
      Number.isFinite(fallbackPortRaw) && fallbackPortRaw > 0 && fallbackPortRaw <= 65535
        ? Math.floor(fallbackPortRaw)
        : 587
    const fallbackSecureRaw = readEnv('SMTP_FALLBACK_SECURE').toLowerCase()
    const fallbackSecure =
      fallbackSecureRaw === 'true' || fallbackSecureRaw === '1' || fallbackSecureRaw === 'yes'
        ? true
        : fallbackSecureRaw === 'false' || fallbackSecureRaw === '0' || fallbackSecureRaw === 'no'
        ? false
        : fallbackPort === 465

    const configs = [primaryConfig]
    if ((fallbackUser || fallbackPass) && !(fallbackHost && fallbackUser && fallbackPass)) {
      console.warn(
        '[EMAIL] Secondary SMTP fallback credentials are set but no usable host could be resolved; set SMTP_FALLBACK_HOST (or use a Gmail fallback user).'
      )
    }
    if (fallbackHost && fallbackUser && fallbackPass) {
      configs.push({
        host: fallbackHost,
        port: fallbackPort,
        secure: fallbackSecure,
        user: fallbackUser,
        pass: fallbackPass,
        from: formatFrom(readEnv('SMTP_FALLBACK_FROM') || fallbackUser, fallbackUser),
      })
    }

    const rejectUnauthorized = readEnv('SMTP_REJECT_UNAUTHORIZED').toLowerCase() !== 'false'
    let lastCode = 'SMTP_ERROR'
    let lastResponseCode: number | undefined

    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i]
      try {
        const transporter = nodemailer.createTransport({
          host: cfg.host,
          port: cfg.port,
          secure: cfg.secure,
          auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
          requireTLS: smtpRequireTls(cfg.secure),
          tls: { rejectUnauthorized },
          // Keep each attempt short so the whole fallback chain fits inside
          // a serverless function time budget; a hanging primary must not
          // starve the fallback transports.
          connectionTimeout: 8000,
          greetingTimeout: 8000,
          socketTimeout: 15000,
        })

        const info = await transporter.sendMail({
          from: cfg.from,
          to: recipients.join(', '),
          subject: cleanSubject,
          text: body,
          html: safeHtml,
          replyTo: cleanReplyTo,
        })
        await transporter.close().catch(() => {})

        return {
          success: true,
          id: info?.messageId,
          transport: 'smtp',
        }
      } catch (err: any) {
        lastCode = typeof err?.code === 'string' ? err.code : 'SMTP_ERROR'
        lastResponseCode = typeof err?.responseCode === 'number' ? err.responseCode : undefined
        console.error(`[EMAIL] SMTP${i > 0 ? ' fallback' : ''} send failed:`, {
          code: lastCode,
          command: typeof err?.command === 'string' ? err.command : undefined,
          responseCode: lastResponseCode,
        })
      }
    }

    // Record and fall through: Resend (below) still gets its chance when
    // configured. Previously this threw immediately, making Resend
    // unreachable whenever SMTP_HOST was set — a misconfigured primary
    // SMTP then broke OTP delivery even with a working Resend setup.
    smtpFailure = `Failed to send email via SMTP (${lastCode}${lastResponseCode ? ` / ${lastResponseCode}` : ''}).`
    console.error('[EMAIL] All SMTP transports failed; trying next transport:', smtpFailure)
  }

  // 2. Resend fallback (legacy configuration)
  const apiKey = readEnv('RESEND_API_KEY')
  if (apiKey) {
    const configuredFrom = readEnv('MAPSTAR_FROM_EMAIL')
    const from = configuredFrom
      ? formatFrom(configuredFrom)
      : 'Mapstar <onboarding@resend.dev>'

    if (!isValidEmailAddress(extractAddress(from))) {
      console.error(
        '[EMAIL] MAPSTAR_FROM_EMAIL is not a valid sender address. Use ' +
          '"Mapstar <no-reply@yourdomain.com>" with a domain verified in Resend, ' +
          'or leave it unset to test with onboarding@resend.dev.'
      )
      resendFailure = 'MAPSTAR_FROM_EMAIL is not a valid sender address.'
    }

    if (!resendFailure) {
    try {
      const resend = new Resend(apiKey)

      const { data, error } = await resend.emails.send({
        from,
        to: recipients,
        subject: cleanSubject,
        text: body,
        html: safeHtml,
        replyTo: cleanReplyTo,
      })

      if (error) {
        console.error('[EMAIL] Failed to send email via Resend:', {
          name: error.name,
          message: error.message,
          statusCode: (error as any).statusCode,
        })
        resendFailure = `Failed to send email via Resend: ${error.message || JSON.stringify(error)}`
      } else {
        return {
          success: true,
          id: data?.id,
          transport: 'resend',
        }
      }
    } catch (err: any) {
      console.error(
        '[EMAIL] Unexpected error sending email via Resend:',
        err?.message || err
      )
      resendFailure = `Failed to send email via Resend: ${err?.message || 'unknown error'}`
    }
    }
  }

  // Every configured transport failed (or none was configured).
  if (smtpFailure && resendFailure) {
    throw new Error(`${smtpFailure} Resend fallback also failed: ${resendFailure}`)
  }
  if (smtpFailure) throw new Error(smtpFailure)
  if (resendFailure) throw new Error(resendFailure)

  // 3. Dev-mode fallback: server-console only, never in production.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Email delivery is not configured. Set SMTP_HOST (or RESEND_API_KEY).')
  }

  console.log('[EMAIL_DEV_MODE] SMTP_HOST and RESEND_API_KEY are unset. Logging email to server console:')
  console.log(`[EMAIL_DEV_MODE] To: ${recipients.join(', ')}`)
  console.log(`[EMAIL_DEV_MODE] Subject: ${cleanSubject}`)
  console.log(`[EMAIL_DEV_MODE] Body:\n${body}`)
  return {
    success: true,
    id: 'dev-mode',
    transport: 'dev',
  }
}
