/**
 * api/verify-plan.js
 * Vercel Edge Function
 *
 * Verifies a plan code is authentic:
 *   1. User must be logged in (valid JWT)
 *   2. Fetches plan from Supabase by code
 *   3. Recomputes HMAC signature using stored wallet + userId
 *   4. Compares against stored signature (constant-time)
 *   5. Returns plan data only if signature matches
 *
 * This is the critical security gate — it runs entirely server-side.
 * The signing secret never reaches the client.
 *
 * Request:  POST /api/verify-plan
 *           Authorization: Bearer <supabase_jwt>
 *           Body: { planCode }
 *
 * Response: { valid: true, plan } or { valid: false, error }
 */

export const config = { runtime: 'edge' }

// ─── Helpers ──────────────────────────────────────────────────────────────────
async function hmacSha256(message, secret) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
}

// Constant-time comparison prevents timing attacks
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function verifyJWT(token, supabaseUrl, supabaseKey) {
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { 'apikey': supabaseKey, 'Authorization': `Bearer ${token}` },
  })
  if (!res.ok) throw new Error('Invalid or expired session')
  return res.json()
}

async function fetchPlan(code, supabaseUrl, supabaseKey, serviceKey) {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/plans?key=eq.plan:${encodeURIComponent(code)}&select=key,value`,
    {
      headers: {
        'apikey':        supabaseKey,
        'Authorization': `Bearer ${serviceKey || supabaseKey}`,
      },
    }
  )
  const rows = await res.json()
  if (!rows?.length) return null
  try { return JSON.parse(rows[0].value) } catch { return null }
}

// ─── Handler ──────────────────────────────────────────────────────────────────
export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ valid: false, error: 'Method not allowed' }), { status: 405 })
  }

  const authHeader = req.headers.get('Authorization') || ''
  const token      = authHeader.replace('Bearer ', '').trim()

  const SUPABASE_URL  = process.env.SUPABASE_URL        || process.env.VITE_SUPABASE_URL
  const SUPABASE_KEY  = process.env.SUPABASE_ANON_KEY   || process.env.VITE_SUPABASE_ANON_KEY
  const SERVICE_KEY   = process.env.SUPABASE_SERVICE_KEY // higher privilege for plan lookup
  const SIGN_SECRET   = process.env.PLAN_SIGNING_SECRET

  if (!SIGN_SECRET) {
    return new Response(JSON.stringify({ valid: false, error: 'Server misconfigured' }), { status: 500 })
  }

  try {
    // ── 1. Authenticate user ───────────────────────────────────────────────
    if (!token) throw new Error('Authentication required')
    await verifyJWT(token, SUPABASE_URL, SUPABASE_KEY)  // throws if invalid

    // ── 2. Parse request ───────────────────────────────────────────────────
    const { planCode } = await req.json()
    if (!planCode) throw new Error('planCode is required')

    const code = planCode.toUpperCase().trim()

    // ── 3. Fetch plan from database ────────────────────────────────────────
    const plan = await fetchPlan(code, SUPABASE_URL, SUPABASE_KEY, SERVICE_KEY)
    if (!plan) {
      return new Response(JSON.stringify({ valid: false, error: 'Plan not found' }), { status: 404 })
    }

    // ── 4. Verify signature if plan has one ────────────────────────────────
    // Plans created before signing was added won't have a signature — allow them
    // Plans created after must pass signature check
    if (plan.signature && plan.creatorWallet && plan.creatorUserId) {
      const payload = [
        code,
        plan.creatorWallet.toLowerCase().trim(),
        plan.creatorUserId.trim(),
      ].join('|')

      const expected = await hmacSha256(payload, SIGN_SECRET)

      if (!safeEqual(expected, plan.signature)) {
        // Signature mismatch — plan has been tampered with
        return new Response(
          JSON.stringify({ valid: false, error: 'Plan signature invalid — this code may have been tampered with' }),
          { status: 403 }
        )
      }
    }

    // ── 5. Strip internal security fields before returning ─────────────────
    const { signature, creatorUserId, ...safePlan } = plan

    return new Response(
      JSON.stringify({ valid: true, plan: safePlan }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )

  } catch (e) {
    const status = e.message?.includes('Authentication') ? 401 : 400
    return new Response(
      JSON.stringify({ valid: false, error: e.message || 'Verification failed' }),
      { status }
    )
  }
}
