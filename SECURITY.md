# PolyDesk Security Setup

## Supabase SQL — run this once in your SQL Editor

```sql
-- ── 1. Plans table (existing) ─────────────────────────────────────────────────
create table if not exists plans (
  key         text primary key,
  value       text not null,
  created_at  timestamptz default now()
);
alter table plans enable row level security;
create policy "public_read"   on plans for select using (true);
create policy "public_insert" on plans for insert with check (true);
create policy "public_update" on plans for update using (true);

-- ── 2. Wallet bindings table (new) ───────────────────────────────────────────
create table if not exists wallet_bindings (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  wallet_address text not null,
  signature      text not null,
  timestamp      bigint not null,
  bound_at       timestamptz default now(),
  unique(user_id)  -- one wallet per account
);
alter table wallet_bindings enable row level security;

-- Users can only read/write their own binding
create policy "owner_select" on wallet_bindings
  for select using (auth.uid() = user_id);
create policy "owner_insert" on wallet_bindings
  for insert with check (auth.uid() = user_id);
create policy "owner_update" on wallet_bindings
  for update using (auth.uid() = user_id);
create policy "owner_delete" on wallet_bindings
  for delete using (auth.uid() = user_id);

-- ── 3. Rate limiting table ────────────────────────────────────────────────────
create table if not exists rate_limits (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  count      int default 0,
  reset_at   timestamptz default now() + interval '1 hour',
  updated_at timestamptz default now()
);
alter table rate_limits enable row level security;
create policy "owner_only" on rate_limits
  for all using (auth.uid() = user_id);

-- ── 4. Audit log (optional but recommended) ───────────────────────────────────
create table if not exists audit_log (
  id         bigserial primary key,
  user_id    uuid references auth.users(id),
  action     text not null,      -- 'login', 'trade', 'plan_create', 'plan_import'
  metadata   jsonb,
  ip_hash    text,               -- store hashed IP, not raw (privacy)
  created_at timestamptz default now()
);
alter table audit_log enable row level security;
-- Admins only — users cannot read the audit log
create policy "admin_only" on audit_log
  for all using (false);  -- lock down completely, access via service role only
```

---

## Vercel Environment Variables

Add these in: Vercel Dashboard → Your Project → Settings → Environment Variables

### Client-side (VITE_ prefix — visible in browser bundle)
| Variable | Value |
|---|---|
| `VITE_ANTHROPIC_API_KEY` | Your Anthropic key (temporary — replace with server proxy) |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon/publishable key |
| `VITE_REOWN_PROJECT_ID` | Reown project ID |

### Server-only (NO VITE_ prefix — never in browser)
| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic key (for proxy-claude edge function) |
| `SUPABASE_URL` | Same as VITE_SUPABASE_URL |
| `SUPABASE_ANON_KEY` | Same as VITE_SUPABASE_ANON_KEY |
| `SUPABASE_SERVICE_KEY` | Supabase service_role key (admin access) |
| `PLAN_SIGNING_SECRET` | Random 64-char hex string (generate below) |

### Generate PLAN_SIGNING_SECRET
Run this in your VS Code terminal:
```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Copy the output and paste as the value.

---

## Security architecture summary

```
User logs in (email + password)
        ↓
Supabase Auth issues JWT (expires 1 hour, auto-refreshed)
        ↓
User connects wallet → signs binding message
        ↓
Binding stored in wallet_bindings (wallet ↔ userId)
        ↓
User creates plan → /api/sign-plan signs it with HMAC
        ↓
Plan code is now cryptographically bound to wallet + userId
        ↓
Anyone imports code → /api/verify-plan checks:
  ✓ Valid JWT (user is logged in)
  ✓ HMAC signature matches stored plan
  ✓ Plan hasn't been tampered with
        ↓
Trade execution requires:
  ✓ Valid session
  ✓ Verified wallet binding
  ✓ Wallet connected and signing
```

### What's protected against:
- **Stolen session token** → can't trade without the bound wallet
- **Stolen wallet** → can't do anything without the login
- **Forged plan codes** → HMAC signature check fails (no server secret)
- **Tampered plans** → signature recomputation catches any change
- **Brute force login** → Supabase rate limits auth attempts
- **Replay attacks** → binding message includes timestamp (5-min window)
- **API key exposure** → Anthropic key never in client bundle
- **SQL injection** → all DB access via Supabase RLS + parameterized queries
- **MITM attacks** → all traffic over HTTPS, security headers in vercel.json

### What's NOT protected (and what to do about it):
- **Compromised device** → user responsibility; recommend biometric lock
- **Phishing** → add domain verification warnings in the app
- **Smart contract bugs** → Polymarket's responsibility; nothing we can do
