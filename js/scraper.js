/* ==========================================================
   Nyumba Find — Apify Scraper
   ------------------------------------------------------------
   Dual mode:
   • In the BROWSER: Scraper.run() is called from app.js. It
     POSTs to /api/scrape on the local Express server, which
     does the real work. This avoids CORS / token exposure.

   • In NODE: server.js calls Scraper.fetchSite(site, input)
     directly. Also runnable as a CLI: `npm run scrape`.

   To use real scraping:
     1. Sign up at https://console.apify.com/sign-up
     2. Copy your API token
     3. cp .env.example .env   →   fill in APIFY_TOKEN
     4. npm install
     5. npm start
   ========================================================== */

(function (root, factory) {
  // Universal module — works in browser and Node
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Scraper = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {

  // ---- Public Apify actor IDs for Kenyan property sites ----
  // Replace these with your own custom actor IDs if you build them.
  // Format:  "username/actor-name"  (must be public or you must own it)
  // Replace 'your-username' with your Apify username after deploying these actors
  const ACTORS = {
    property24:   'your-username/nyumbafind-property24',
    buyrentkenya: 'your-username/nyumbafind-buyrentkenya',
    jumia:        'your-username/nyumbafind-jumia',
    ghetto:       'your-username/nyumbafind-ghetto',
    hauzisha:     'your-username/nyumbafind-hauzisha'
  };

  /**
   * Browser entry — POSTs to local backend.
   */
  async function run(sites) {
    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sites && sites.length ? { sites } : {})
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Scrape failed (${res.status})`);
      }
      return json;
    } catch (err) {
      // Fallback: when opening index.html directly via file:// the
      // fetch will fail. In that case, return a soft error so the
      // app still works offline with sample data.
      if (err.message && err.message.toLowerCase().includes('fetch')) {
        return { ok: false, error: 'Backend not reachable. Run `npm start` to enable live scraping.' };
      }
      throw err;
    }
  }

  /**
   * Node entry — call Apify directly for a single site.
   * Returns array of normalized listings.
   */
  async function fetchSite(siteKey, searchInput = {}) {
    const actorId = ACTORS[siteKey];
    if (!actorId) throw new Error(`Unknown site: ${siteKey}. Allowed: ${Object.keys(ACTORS).join(', ')}`);

    const { ApifyClient } = require('apify-client');
    const token = process.env.APIFY_TOKEN;
    if (!token) throw new Error('APIFY_TOKEN env var not set');

    const client = new ApifyClient({ token });

    console.log(`  [apify]   calling actor: ${actorId}`);
    const run = await client.actor(actorId).call(searchInput);
    const { items } = await client.dataset(run.defaultDatasetId).listItems();
    return items.map((it) => normalize(it, siteKey));
  }

  /**
   * Normalize Apify output into our internal listing shape.
   */
  function normalize(raw, source) {
    const id = raw.id || raw.url || `${source}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return {
      id: String(id),
      title: raw.title || raw.name || 'Untitled listing',
      location: raw.location || raw.address || '',
      area: raw.area || (raw.location || '').split(',')[0].trim(),
      price: Number(raw.price) || 0,
      currency: raw.currency || 'KES',
      type: /sale/i.test(raw.type || '') ? 'sale' : 'rent',
      bedrooms: Number(raw.bedrooms || raw.beds || 0),
      bathrooms: Number(raw.bathrooms || raw.baths || 0),
      propertyType: raw.propertyType || raw.type || 'Property',
      amenities: Array.isArray(raw.amenities) ? raw.amenities : [],
      contact: raw.contact || raw.phone || '',
      link: raw.url || raw.link || '',
      source: source + (source.endsWith('.co.ke') ? '' : '.co.ke'),
      photo: Array.isArray(raw.photos) ? raw.photos[0] : (raw.photo || raw.image || ''),
      lat: parseFloat(raw.lat || raw.latitude) || null,
      lng: parseFloat(raw.lng || raw.longitude) || null,
      posted: raw.posted || raw.date || new Date().toISOString().slice(0, 10)
    };
  }

  /**
   * CLI entry — scrape all sites, write to data/listings.json.
   * Run: npm run scrape
   */
  async function runAll() {
    require('dotenv').config();
    if (!process.env.APIFY_TOKEN) {
      console.error('❌  APIFY_TOKEN not set. Copy .env.example to .env and add your token.');
      process.exit(1);
    }
    const fs = require('fs');
    const path = require('path');

    const dataFile = path.join(__dirname, '..', 'data', 'listings.json');
    let existing = [];
    try { existing = JSON.parse(fs.readFileSync(dataFile, 'utf8')).listings || []; } catch (_) {}

    const all = [];
    const errors = [];
    for (const site of Object.keys(ACTORS)) {
      try {
        console.log(`\n→ ${site}...`);
        const items = await fetchSite(site, { maxItems: 50 });
        console.log(`  ✓ ${items.length} listings`);
        all.push(...items);
      } catch (err) {
        console.error(`  ✗ ${site} failed:`, err.message);
        errors.push({ site, error: err.message });
      }
    }

    // Merge with existing (dedupe by id)
    const seen = new Map();
    existing.forEach((l) => seen.set(l.id, l));
    let added = 0;
    all.forEach((l) => { if (!seen.has(l.id)) { seen.set(l.id, l); added++; } });
    const merged = Array.from(seen.values());

    fs.writeFileSync(dataFile, JSON.stringify({ listings: merged, lastUpdated: new Date().toISOString() }, null, 2));
    console.log(`\n✅  Wrote ${merged.length} listings (${added} new) to ${dataFile}`);
    if (errors.length) {
      console.log(`\n⚠️  ${errors.length} site(s) failed:`, errors);
    }
  }

  return { run, fetchSite, runAll, normalize, ACTORS };
});
