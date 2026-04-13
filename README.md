# PolyDesk

AI-powered Polymarket assistant — live market data, AI edge analysis, bet scheduling, and shareable betting plans.

## Project structure

```
src/
├── main.jsx                    # Entry point + Capacitor bootstrap
├── App.jsx                     # Root: nav, tab routing, scheduler state
├── hooks/
│   └── useScheduler.js         # Global bet queue + auto-fire timers
├── lib/
│   ├── config.js               # All env vars in one place
│   ├── api.js                  # Polymarket Gamma + Claude API
│   ├── storage.js              # localStorage + Supabase adapter
│   ├── plans.js                # Plan encode/decode/activate logic
│   └── styles.js               # Global CSS string
├── components/
│   ├── Icons.jsx               # SVG icon set
│   ├── Toast.jsx               # Notification toast
│   └── ActivateModal.jsx       # Plan activation bottom sheet
└── pages/
    ├── Markets.jsx             # Market list + detail + AI analysis
    ├── Scout.jsx               # AI market scout
    ├── Portfolio.jsx           # Position tracker + P&L
    └── Schedule/
        ├── index.jsx           # Schedule tab container (sub-tabs)
        ├── Queue.jsx           # Pending/executed bet queue
        ├── Plans.jsx           # Plan list + manager
        ├── PlanBuilder.jsx     # Create/edit a plan
        ├── PlanDetail.jsx      # Plan detail + share code
        └── Import.jsx          # Import by code or encoded string
```

---

## Local development

```bash
# 1. Clone and install
git clone https://github.com/YOUR_USERNAME/polydesk.git
cd polydesk
npm install

# 2. Set environment variables
cp .env.example .env
# Edit .env and fill in:
#   VITE_ANTHROPIC_API_KEY  →  https://console.anthropic.com
#   VITE_SUPABASE_URL       →  https://supabase.com (free tier)
#   VITE_SUPABASE_ANON_KEY  →  Supabase project settings

# 3. Start dev server
npm run dev
# → http://localhost:3000
```

---

## Deploy: Web (Vercel)

### Option A — Vercel dashboard (easiest)
1. Push to GitHub
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import repo
3. Add environment variables in Vercel dashboard (same 3 keys as `.env`)
4. Click **Deploy**

Auto-deploy is wired in `.github/workflows/deploy.yml` — every push to `main` triggers a new production build.

### Option B — Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```

### Custom domain
Vercel dashboard → your project → Settings → Domains

---

## Deploy: iOS (App Store)

**Prerequisites:** Mac · Xcode 15+ · Apple Developer account ($99/yr at developer.apple.com)

```bash
# Build web assets and sync to native
npm run build
npm run cap:sync     # runs: npx cap sync

# Open in Xcode
npm run cap:ios      # runs: npx cap open ios
```

**In Xcode:**
1. Select your Apple Team under Signing & Capabilities
2. Change Bundle Identifier to something unique: `com.yourname.polydesk`
3. Set Version + Build number
4. **Product → Archive → Distribute App → App Store Connect**

**App Store Connect checklist:**
- [ ] App name, subtitle, description, keywords
- [ ] Screenshots for iPhone 15 Pro (6.7") — use Simulator
- [ ] Privacy policy URL (required for finance apps)
- [ ] Age rating: 17+ (Financial)
- [ ] Disclaimer: "PolyDesk is an informational tool. Real-money prediction market trading may be restricted in your jurisdiction."

Review time: ~1–2 business days

---

## Deploy: Android (Play Store)

**Prerequisites:** Android Studio · Google Play Developer account ($25 one-time)

```bash
npm run build
npm run cap:sync
npx cap open android    # opens Android Studio
```

**In Android Studio:**
1. **Build → Generate Signed Bundle / APK**
2. Create or use existing keystore — store it safely, you need it for all future updates
3. Build **Release AAB** (Android App Bundle, not APK)

**Play Console:**
1. Create app → Production track
2. Upload the `.aab` file
3. Fill store listing, screenshots, content rating questionnaire
4. Submit for review

Review time: ~1–3 business days

---

## Supabase setup (shared plan codes)

```sql
-- Run this in your Supabase SQL Editor once
create table if not exists plans (
  key         text primary key,
  value       text not null,
  created_at  timestamptz default now()
);

alter table plans enable row level security;

create policy "public_read"   on plans for select using (true);
create policy "public_insert" on plans for insert with check (true);
create policy "public_update" on plans for update using (true);
```

Without Supabase, plan codes only work on the same device (localStorage fallback).

---

## GitHub Secrets

Add these in your repo → Settings → Secrets → Actions:

| Secret                  | Where to get it                        |
|-------------------------|----------------------------------------|
| `VITE_ANTHROPIC_API_KEY`| console.anthropic.com                  |
| `VITE_SUPABASE_URL`     | Supabase → Project Settings → API      |
| `VITE_SUPABASE_ANON_KEY`| Supabase → Project Settings → API      |
| `VERCEL_TOKEN`          | vercel.com/account/tokens              |
| `VERCEL_ORG_ID`         | `.vercel/project.json` (after 1st deploy) |
| `VERCEL_PROJECT_ID`     | `.vercel/project.json` (after 1st deploy) |

---

## Pre-launch checklist

- [ ] Move Anthropic API calls to a backend proxy (Vercel Edge Function) — never ship API keys in client bundles
- [ ] Add real wallet signing (WalletConnect or Magic.link) for live bet execution
- [ ] Replace app icons in `public/icons/` — see `public/icons/README.md`
- [ ] Add Privacy Policy and Terms of Service pages
- [ ] Add geographic restriction disclaimer (Polymarket real-money trading is blocked in the US)
- [ ] Test on a real iOS device and a real Android device before store submission
- [ ] Set up error monitoring (Sentry free tier)
