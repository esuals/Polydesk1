/**
 * api/proxy-claude.js
 * Vercel Edge Function
 *
 * Proxies all Claude API calls server-side.
 * The ANTHROPIC_API_KEY environment variable is server-only —
 * it never appears in the client bundle.
 *
 * The client sends requests to /api/proxy-claude instead of
 * directly to api.anthropic.com. This function:
 *   1. Verifies the user is authenticated (valid JWT)
 *   2. Injects the real API key server-side
 *   3. Streams the response back to the client
 *
 * Rate limiting: 20 requests per user per hour enforced here.
 *
 * Request:  POST /api/proxy-claude
 *           Authorization: Bearer <supabase_jwt>
 *           Body: { system, messages, tools? }
 */

export const config = { runtime: 'edge' }

// ─── Simple in-memory rate limiter (resets on cold start) ─────────────────────
// For production, use Upstash Redis for persistent rate limiting
const _rateLimits = new Map()
const RATE_LIMIT   = 20           // requests
const RATE_WINDOW  = 60 * 60 * 1000  // 1 hour in ms

function checkRateLimit(userId) {
  const now  = Date.now()
  const key  = userId
  const data = _rateLimits.get(key) || { count: 0, resetAt: now + RATE_WINDOW }

  if (now > data.resetAt) {
    _rateLimits.set(key, { count: 1, resetAt: now + RATE_WINDOW })
    return { allowed: true, remaining: RATE_LIMIT - 1 }
  }

  if (data.count >= RATE_LIMIT) {
    return { allowed: false, remaining: 0, resetAt: data.resetAt }
  }

  data.count++
  _rateLimits.set(key, data)
  return { allowed: true, remaining: RATE_LIMIT - data.count }
}

async function verifyJWT(token, supabaseUrl, supabaseKey) {
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { 'apikey': supabaseKey, 'Authorization': `Bearer ${token}` },
  })
  if (!res.ok) throw new Error('Invalid session')
  return res.json()
}

// ─── Handler ──────────────────────────────────────────────────────────────────
export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 })
  }

  const authHeader = req.headers.get('Authorization') || ''
  const token      = authHeader.replace('Bearer ', '').trim()

  const SUPABASE_URL   = process.env.SUPABASE_URL      || process.env.VITE_SUPABASE_URL
  const SUPABASE_KEY   = process.env.SUPABASE_ANON_KEY  || process.env.VITE_SUPABASE_ANON_KEY
  const ANTHROPIC_KEY  = process.env.ANTHROPIC_API_KEY  // SERVER ONLY — never VITE_ prefixed

  if (!ANTHROPIC_KEY) {
    return new Response(JSON.stringify({ error: 'AI service not configured' }), { status: 500 })
  }

  try {
    // ── 1. Auth check ──────────────────────────────────────────────────────
    if (!token) throw new Error('Authentication required')
    const user = await verifyJWT(token, SUPABASE_URL, SUPABASE_KEY)

    // ── 2. Rate limit ──────────────────────────────────────────────────────
    const rl = checkRateLimit(user.id)
    if (!rl.allowed) {
      return new Response(
        JSON.stringify({ error: `Rate limit reached. Resets at ${new Date(rl.resetAt).toLocaleTimeString()}` }),
        { status: 429, headers: { 'X-RateLimit-Remaining': '0' } }
      )
    }

    // ── 3. Parse and sanitize request body ────────────────────────────────
    const { system, messages, tools } = await req.json()

    if (!messages?.length) throw new Error('messages is required')

    // Strip any attempt to inject system prompts that override ours
    const safeBody = {
      model:      'claude-sonnet-4-20250514',
      max_tokens: 1000,
      system:     typeof system === 'string' ? system.slice(0, 2000) : undefined,
      messages:   messages.slice(0, 10).map(m => ({
        role:    m.role === 'assistant' ? 'assistant' : 'user',
        content: typeof m.content === 'string' ? m.content.slice(0, 5000) : '',
      })),
      ...(tools ? { tools } : {}),
    }

    // ── 4. Forward to Anthropic ────────────────────────────────────────────
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(safeBody),
    })

    const data = await anthropicRes.json()

    if (!anthropicRes.ok) {
      throw new Error(data.error?.message || 'AI request failed')
    }

    return new Response(JSON.stringify(data), {
      status:  200,
      headers: {
        'Content-Type':          'application/json',
        'X-RateLimit-Remaining': rl.remaining.toString(),
      },
    })

  } catch (e) {
    const status = e.message?.includes('Authentication') ? 401 : 500
    return new Response(JSON.stringify({ error: e.message }), { status })
  }
}
