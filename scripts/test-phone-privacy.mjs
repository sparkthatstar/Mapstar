import { spawn } from 'child_process'
import http from 'http'

function request(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const reqHeaders = { ...headers }
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json'
      reqHeaders['Content-Length'] = Buffer.byteLength(payload)
    }
    const r = http.request(
      { hostname: '127.0.0.1', port: 3097, path, method, headers: reqHeaders },
      (res) => {
        let out = ''
        res.on('data', (c) => (out += c))
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(out) })
          } catch {
            resolve({ status: res.statusCode, raw: out })
          }
        })
      }
    )
    r.on('error', reject)
    if (payload) r.write(payload)
    r.end()
  })
}

async function waitForServer() {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await request('GET', '/api')
      if (r.status === 200) return
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('Server did not start')
}

;(async () => {
  const srv = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', '3097'], {
    cwd: process.cwd(),
    stdio: 'ignore',
  })
  try {
    await waitForServer()

    // Scenario A: Unauthenticated visitor
    const profileUnauth = await request('GET', '/api/chat?action=user-profile&targetUserId=nonexistent')
    const searchUnauth = await request('GET', '/api/chat?action=search-users&q=a')
    const privacyUnauth = await request('GET', '/api/privacy/phone')
    const revealUnauth = await request('POST', '/api/privacy/phone/reveal', { targetUserId: 'nonexistent' })
    const listingsPublic = await request('GET', '/api/listings')

    // Scenario D: Anti-scraping rate limit test (16 rapid requests from same IP)
    let rateLimitedStatus = null
    for (let i = 0; i < 16; i++) {
      const r = await request('POST', '/api/privacy/phone/reveal', { targetUserId: `test-target-${i}` })
      if (r.status === 429) {
        rateLimitedStatus = 429
        break
      }
    }

    console.log(JSON.stringify({
      unauthProfileStatus: profileUnauth.status,
      unauthSearchStatus: searchUnauth.status,
      unauthPrivacySettingsStatus: privacyUnauth.status,
      unauthRevealStatus: revealUnauth.status,
      publicListingsStatus: listingsPublic.status,
      publicListingsHasPhoneField: JSON.stringify(listingsPublic.json || {}).includes('"phone"'),
      antiScrapeRateLimitTriggered: rateLimitedStatus,
    }, null, 2))
  } finally {
    srv.kill()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
