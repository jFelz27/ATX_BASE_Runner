# ATX 3D — Downtown Austin Photorealistic 3D Tiles (CesiumJS + Vite + TypeScript)

A ready-to-upload starter project that streams **real Google Photorealistic 3D Tiles** of downtown Austin, Texas in the browser using **CesiumJS**, **Vite**, and **TypeScript**.

Includes:
- Selectable 2026 downtown Austin skyscrapers (Waterline, Sixth & Guadalupe, The Republic, The Independent, The Austonian, ATX Tower, Fairmont Austin, Frost Bank Tower)
- **Orbit**, **Street Walk** (`WASD` + `Shift` sprint), and **BASE Drop** (`Space` to open/cut parachute) camera modes
- Live **1.00-mile Texas State Capitol Escape Ring** in 3D + corner radar minimap
- Runtime API key modal (works in StackBlitz without editing files) + `VITE_GOOGLE_MAPS_API_KEY` env var support (ideal for Vercel)

---

## Option A: Run in StackBlitz (no desktop install)
1. Go to [stackblitz.com](https://stackblitz.com/) and create/upload a project using this unzipped folder (or push to a GitHub repo and open `stackblitz.com/github/<you>/<repo>`).
2. Wait for `npm install` to finish automatically.
3. In the preview pane, paste your Google Maps Platform API key when prompted and click **Load Real 3D Austin**.

## Option B: Deploy to Vercel
1. Push this folder to a GitHub repository.
2. Import the repo in [vercel.com](https://vercel.com/). Framework preset is auto-detected as **Vite** (`vercel.json` is already included).
3. Under **Project Settings → Environment Variables**, add:
   - Name: `VITE_GOOGLE_MAPS_API_KEY`
   - Value: your restricted Google Maps API key
4. Click **Deploy**.

## Option C: Run Locally
```bash
npm install
cp .env.example .env
# Paste your key into .env
npm run dev
```

---

## Getting & Protecting Your Free-Tier Google Maps API Key
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Enable **Billing** (required even to use the free monthly usage tier).
3. Go to **APIs & Services → Library**, search for **Map Tiles API**, and click **Enable**.
4. Go to **APIs & Services → Credentials → Create Credentials → API key**.
5. Click the new key to restrict it:
   - **Application restrictions → Websites (HTTP referrers):** add `http://localhost:5173/*`, your `https://*.vercel.app/*` domain, and/or `https://*.stackblitz.io/*`.
   - **API restrictions → Restrict key:** select only **Map Tiles API**.
6. Set a **Billing Budget & Alert** (e.g. $5/month) in **Billing → Budgets & alerts** so you get notified long before unexpected usage.
