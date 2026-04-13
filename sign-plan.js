/**
 * api/sign-plan.js
 * Vercel Edge Function — runs on the server, never in the browser.
 *
 * Signs a plan code with HMAC-SHA256 using the server secret.
 * The secret (PLAN_SIGNING_SECRET) is a Vercel environment variable
 * and is NEVER sent to the client.
 *
 * Request:  POST /api/sign-plan
 *           Authorization: Bearer <supabase_jwt>
 *           Body: { planCode, walletAddress }
 *
 * Response: { signature }
 */

export const config = { runtime: 'edge' }

// ─── Helpers (duplicated from planSigning.js — edge functions are isolated) ───
async function hmacSha256(message, secret) {
  const enc     = new TextEncoder()
  const key     = await crypto.subtle.importKey(
    'raw', enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign']
  )
  const sig   = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
}

async function verifyJWT(token, supabaseUrl, supabaseKey) {
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { 'apikey': supabaseKey, 'Authorization': `Bearer ${token}` },
  })
  if (!res.ok) throw new Error('Invalid token')
  return res.json()
}

// ─── Handler ──────────────────────────────────────────────────────────────────
export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 })
  }

  // ── 1. Verify auth header ──────────────────────────────────────────────────
  const authHeader = req.headers.get('Authorization') || ''
  const token      = authHeader.replace('Bearer ', '').trim()
  if (!token) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401 })
  }

  const SUPABASE_URL = process.env.SUPABASE_URL       || process.env.VITE_SUPABASE_URL
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const SIGN_SECRET  = process.env.PLAN_SIGNING_SECRET

  if (!SIGN_SECRET) {
    return new Response(JSON.stringify({ error: 'Server not configured' }), { status: 500 })
  }

  try {
    // ── 2. Verify JWT is valid and get userId ──────────────────────────────
    const user = await verifyJWT(token, SUPABASE_URL, SUPABASE_KEY)

    // ── 3. Parse request body ──────────────────────────────────────────────
    const { planCode, walletAddress } = await req.json()

    if (!planCode || !walletAddress) {
      return new Response(JSON.stringify({ error: 'planCode and walletAddress required' }), { status: 400 })
    }

    // ── 4. Build canonical payload ─────────────────────────────────────────
    const payload = [
      planCode.toUpperCase().trim(),
      walletAddress.toLowerCase().trim(),
      user.id,
    ].join('|')

    // ── 5. Sign it ─────────────────────────────────────────────────────────
    const signature = await hmacSha256(payload, SIGN_SECRET)

    return new Response(JSON.stringify({ signature }), {
      status:  200,
      headers: { 'Content-Type': 'application/json' },
    })

  } catch (e) {
    return new Response(JSON.stringify({ error: e.message || 'Signing failed' }), { status: 401 })
  }
}
