# Nyumba Find 🏠

> A Kenyan house-hunting web app — search rental and sale listings across Nairobi, Kiambu, Kajiado and Machakos. Scrapes live data via Apify, displays with Leaflet maps, WhatsApp contact, and favourites.

![Stack](https://img.shields.io/badge/Node-%3E=18-green) ![License](https://img.shields.io/badge/license-MIT-blue)

---

## ✨ Features

- 🔍 **Search** by title, area, or amenity
- 🎛️ **Filters**: rent/sale · 18 locations · 1–5+ bedrooms · min/max price in KES
- ↕️ **Sort**: Newest · Cheapest · Most expensive · Most bedrooms
- 🏘️ **Card grid** with photos, badges, beds/baths, amenities
- ⭐ **Favourites** persisted in `localStorage`
- 💬 **WhatsApp button** on every listing (auto-formats `07…` → `2547…`)
- 🗺️ **Leaflet map view** with markers, popups and auto-fit bounds
- 🔄 **Live scraping** from 5 Kenyan property sites via Apify
- 📱 **Mobile-friendly** responsive layout
- 🟢 Green & white theme (`#1B5E20`)

---

## 🚀 Quick Start

```bash
# 1. Install dependencies
cd nyumba-find
npm install

# 2. (Optional) Configure live scraping
cp .env.example .env
# → edit .env and paste your APIFY_TOKEN

# 3. Start the server
npm start
```

Then open **http://127.0.0.1:3000** in your browser.

> 💡 **Without an Apify token**, the app still works fully — it loads 18 sample listings from `data/listings.json`. The "Scrape Now" button will just show an error telling you to set the token.

---

## 🔑 Get an Apify Token (for live scraping)

1. Sign up free at https://console.apify.com/sign-up
2. Go to **Settings → Integrations → Personal API tokens**
3. Click **Create new token** and copy it
4. Paste it into `.env` as `APIFY_TOKEN=...`

> The default actor IDs in `js/scraper.js` are placeholders. To use real actors, either:
> - Find public Apify actors for the 5 sites (search the Apify Store)
> - Or build your own custom actors and replace the IDs in `ACTORS` in `js/scraper.js`

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET`  | `/api/listings` | All current listings (JSON) |
| `GET`  | `/api/health`   | Server health + config status |
| `POST` | `/api/scrape`   | Scrape all 5 sites, merge into `data/listings.json` |
| `POST` | `/api/scrape/:site` | Scrape one site (`property24`, `buyrentkenya`, `jumia`, `ghetto`, `hauzisha`) |

### Example: scrape all sites
```bash
curl -X POST http://127.0.0.1:3000/api/scrape \
  -H "Content-Type: application/json" \
  -d '{}'
```
Response:
```json
{
  "ok": true,
  "scraped": 245,
  "added": 230,
  "total": 248,
  "lastUpdated": "2024-12-24T10:30:00.000Z",
  "errors": []
}
```

### Example: scrape one site
```bash
curl -X POST http://127.0.0.1:3000/api/scrape/property24
```

---

## 🏗️ Architecture

```
┌─────────────────────┐         ┌──────────────────────┐         ┌──────────────┐
│  Browser (frontend) │ ──HTTP─→│  Express server.js   │ ──SDK──→│  Apify Cloud │
│  index.html, app.js │ ←────── │  /api/* proxy        │ ←────── │  5 actors    │
└─────────────────────┘         └──────────────────────┘         └──────────────┘
                                       │
                                       ↓ merges into
                                  data/listings.json
```

- **Frontend** is plain HTML/CSS/JS — no build step
- **Server** proxies Apify calls (avoids CORS + keeps token secret)
- **Storage** is a single `data/listings.json` file (deduplicated by id)

---

## 📁 Project Structure

```
nyumba-find/
├── server.js                 # Express server + Apify proxy
├── package.json
├── .env.example              # Copy to .env, add APIFY_TOKEN
├── index.html                # Main app page
├── css/
│   └── style.css             # Green & white theme
├── js/
│   ├── app.js                # Search, filters, sort, favourites, map
│   ├── data.js               # 18 sample listings (offline fallback)
│   └── scraper.js            # Apify SDK wrapper (universal module)
├── data/
│   └── listings.json         # Live cache (auto-merged)
└── README.md
```

---

## 🛠️ Scripts

| Command | What it does |
|---|---|
| `npm start` | Start the Express server (frontend + API) |
| `npm run dev` | Same, with `--watch` for auto-reload |
| `npm run scrape` | Run scraper once from CLI, write to `data/listings.json` |

---

## 🌍 Scraped Sites

| Site | URL |
|---|---|
| Property24 Kenya | https://property24.co.ke |
| BuyRent Kenya | https://buyrentkenya.com |
| Jumia Houses | https://jumia.co.ke/houses |
| Ghetto Kenya | https://ghetto.co.ke |
| Hauzisha | https://hauzisha.co.ke |

---

## 📝 License

MIT
