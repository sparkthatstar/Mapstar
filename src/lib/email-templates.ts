export type OtpEmailPurpose = 'SIGNUP_VERIFY' | 'LOGIN_VERIFY' | 'PASSWORD_RESET'

export interface OtpEmailTemplateInput {
  /** Recipient display name (falls back to "there"). */
  name?: string | null
  /** 6-digit one-time code. */
  code: string
  purpose: OtpEmailPurpose
  expiresInMinutes: number
}

export interface EmailTemplate {
  subject: string
  text: string
  html: string
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const PURPOSE_COPY: Record<
  OtpEmailPurpose,
  { label: string; action: string; subjectLabel: string; ignore: string }
> = {
  SIGNUP_VERIFY: {
    label: 'Verify your email address',
    action: 'verify your email address and activate your Mapstar account',
    subjectLabel: 'verification code',
    ignore: 'If you did not create a Mapstar account, you can safely ignore this email.',
  },
  LOGIN_VERIFY: {
    label: 'Complete your sign-in',
    action: 'complete your Mapstar sign-in',
    subjectLabel: 'sign-in code',
    ignore: 'If you did not try to sign in, change your password immediately and ignore this code.',
  },
  PASSWORD_RESET: {
    label: 'Reset your password',
    action: 'reset your Mapstar password',
    subjectLabel: 'password reset code',
    ignore: 'If you did not request a password reset, you can safely ignore this email; your password will not change.',
  },
}

export function renderOtpEmail({
  name,
  code,
  purpose,
  expiresInMinutes,
}: OtpEmailTemplateInput): EmailTemplate {
  const copy = PURPOSE_COPY[purpose]
  const displayName = (name || '').trim() || 'there'
  const safeName = escapeHtml(displayName)
  const safeCode = escapeHtml(code)
  const expiry = Math.max(1, Math.floor(expiresInMinutes))

  const subject = `${code} is your Mapstar ${copy.subjectLabel}`

  const text = [
    `Hello ${displayName},`,
    '',
    `Your Mapstar ${copy.subjectLabel} is: ${code}`,
    '',
    `Enter this code to ${copy.action}. The code expires in ${expiry} minutes and can only be used once.`,
    '',
    copy.ignore,
    '',
    'For your security, never share this code with anyone. Mapstar staff will never ask you for it.',
    '',
    '— The Mapstar Team',
  ].join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#EEF3FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F1B2D;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#EEF3FB;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #DCE7F7;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#071636 0%,#0D2352 55%,#16346E 100%);padding:26px 28px;text-align:left;">
                <div style="font-size:22px;font-weight:800;letter-spacing:0.08em;color:#FFFFFF;">MAPSTAR <span style="color:#FFC93C;font-style:italic;">PRO</span></div>
                <div style="margin-top:4px;font-size:12px;color:#BFD3F7;">Properties, Vehicles &amp; Marketplace</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#0F1B2D;">${escapeHtml(copy.label)}</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#475874;">
                  Hello ${safeName}, use the one-time code below to ${escapeHtml(copy.action)}.
                </p>
                <div style="margin:0 0 18px;padding:18px 12px;border-radius:14px;background-color:#F3F7FE;border:1px solid #DCE7F7;text-align:center;">
                  <div style="font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#5F7291;margin-bottom:6px;">Your 6-digit code</div>
                  <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#3B6FE0;padding-left:10px;">${safeCode}</div>
                </div>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#475874;">
                  This code expires in <strong>${expiry} minutes</strong> and can only be used once.
                </p>
                <p style="margin:0 0 18px;font-size:13px;line-height:1.55;color:#475874;">
                  ${escapeHtml(copy.ignore)}
                </p>
                <div style="padding:12px 14px;border-radius:12px;background-color:#FFF8E6;border:1px solid #F2DFAD;font-size:12px;line-height:1.5;color:#6B5314;">
                  For your security, never share this code with anyone. Mapstar staff will never ask you for it.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid #EDF3FD;font-size:11px;line-height:1.5;color:#7A8BA6;">
                You received this email because a request was made for your Mapstar account. If this wasn't you, no action is needed.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { subject, text, html }
}
