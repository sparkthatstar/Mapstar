/**
 * Mapstar Flutterwave transfer relay (fixed-IP forwarding).
 *
 * Why: Flutterwave only processes outbound transfers (and transfer-fee
 * quotes) from IP-whitelisted server addresses. Vercel serverless functions
 * have dynamic egress IPs that cannot be whitelisted reliably. This tiny
 * relay runs on any host with a static public IP (e.g. a €4–5/mo VPS):
 * whitelist the VPS IP in the Flutterwave dashboard, point
 * FLW_TRANSFER_PROXY_URL at this relay, and transfer calls egress from the
 * whitelisted IP. The Flutterwave secret key never lives here — callers
 * pass their own Authorization header; the relay only checks a shared
 * secret and forwards.
 *
 * Run:
 *   FLW_TRANSFER_PROXY_SECRET=<long-random-secret> PORT=8790 node scripts/flutterwave-relay.mjs
 *
 * Put it behind HTTPS (Caddy/nginx reverse proxy or a TLS terminator) and
 * set FLW_TRANSFER_PROXY_URL=https://<your-relay-host> in Vercel. Requires
 * Node >= 18 (global fetch). No dependencies.
 */
import http from 'node:http'

const PORT = Number(process.env.PORT || 8790)
const SECRET = (process.env.FLW_TRANSFER_PROXY_SECRET || '').trim()

if (!SECRET) {
  console.error('FLW_TRANSFER_PROXY_SECRET is required')
  process.exit(1)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_000_000) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  const json = (status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(payload))
  }
  try {
    if ((req.headers['x-mapstar-proxy-secret'] || '') !== SECRET) {
      return json(403, { status: 'error', message: 'Forbidden' })
    }
    const url = new URL(req.url || '/', 'http://relay.local')
    const path = url.pathname.startsWith('/v3/') ? url.pathname : `/v3${url.pathname}`
    if (!path.startsWith('/v3/transfers')) {
      return json(404, { status: 'error', message: 'Only transfer endpoints are relayed' })
    }
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
    const upstream = await fetch(`https://api.flutterwave.com${path}${url.search}`, {
      method: req.method,
      headers: {
        Authorization: req.headers.authorization || '',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body && body.length > 0 ? body : undefined,
    })
    const text = await upstream.text()
    res.writeHead(upstream.status, { 'Content-Type': 'application/json' })
    res.end(text)
  } catch (err) {
    console.error('[relay] upstream failed:', err?.message || err)
    return json(502, { status: 'error', message: 'Relay upstream failed' })
  }
})

server.listen(PORT, () => {
  console.log(`Flutterwave transfer relay listening on port ${PORT} (transfers only)`)
})
