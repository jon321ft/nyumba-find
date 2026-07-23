/* ==========================================================
   Nyumba Find — Express Server
   ------------------------------------------------------------
   Serves static frontend + provides /api/* endpoints.
   Data is stored in Google Sheets.
   ========================================================== */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { google } = require('googleapis');
const Scraper = require('./js/scraper');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

app.use(cors());
app.use(express.json());

// ----- Static frontend -----
app.use(express.static(path.join(__dirname)));

// ----- Google Sheets Setup -----
const GOOGLE_SHEET_ID = process.env.GOOGLE_SHEET_ID || '1rARzhMujM7PoqQJkYBuuCeFzbhayF3azYOLuNwNXVpk';
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const credentialsPath = path.join(__dirname, 'google-credentials.json');
let sheetsClient = null;

async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;

  try {
    const credentials = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
    const auth = new google.auth.JWT(
      credentials.client_email,
      null,
      credentials.private_key,
      SCOPES
    );
    sheetsClient = google.sheets({ version: 'v4', auth });
    console.log('  ✓ Google Sheets authenticated');

    // Ensure "Listings" tab exists with headers
    await ensureSheetTab(sheetsClient);
    return sheetsClient;
  } catch (err) {
    console.error('  ✗ Google Sheets auth failed:', err.message);
    return null;
  }
}

// Ensure the "Listings" tab exists with proper headers
async function ensureSheetTab(sheets) {
  try {
    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: GOOGLE_SHEET_ID });
    const existingTabs = spreadsheet.data.sheets.map(s => s.properties.title);

    if (!existingTabs.includes('Listings')) {
      // Create the "Listings" tab
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: GOOGLE_SHEET_ID,
        resource: {
          requests: [{ addSheet: { properties: { title: 'Listings' } } }]
        }
      });
      console.log('  ✓ Created "Listings" tab');
    }

    // Write headers if first row is empty
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: GOOGLE_SHEET_ID,
      range: 'Listings!A1:R1'
    }).catch(() => ({ data: { values: [] } }));

    if (!res.data.values || res.data.values.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: GOOGLE_SHEET_ID,
        range: 'Listings!A1',
        valueInputOption: 'RAW',
        resource: { values: [HEADERS] }
      });
      console.log('  ✓ Wrote column headers to Listings tab');
    }
  } catch (err) {
    console.warn('  ⚠ Could not auto-create Listings tab:', err.message);
    console.warn('    → Create a tab called "Listings" manually in your Google Sheet');
  }
}

// Column headers for the sheet
const HEADERS = [
  'id', 'title', 'location', 'area', 'price', 'currency', 'type',
  'bedrooms', 'bathrooms', 'propertyType', 'amenities', 'contact',
  'link', 'source', 'photo', 'lat', 'lng', 'posted'
];

// ----- Data helpers (Google Sheets) -----
async function readListings() {
  const sheets = await getSheetsClient();
  if (!sheets) return readFallback();

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: GOOGLE_SHEET_ID,
      range: 'Listings!A:R'
    });
    const rows = res.data.values;
    if (!rows || rows.length <= 1) return [];

    const dataRows = rows.slice(1); // skip header row
    return dataRows.map(row => {
      const obj = {};
      HEADERS.forEach((h, i) => {
        let val = row[i] || '';
        // Parse numeric fields
        if (['price', 'bedrooms', 'bathrooms', 'lat', 'lng'].includes(h)) {
          val = parseFloat(val) || 0;
        }
        // Parse amenities from comma-separated string
        if (h === 'amenities') {
          val = val ? val.split(',').map(s => s.trim()).filter(Boolean) : [];
        }
        obj[h] = val;
      });
      return obj;
    });
  } catch (err) {
    console.error('  ✗ Failed to read from Google Sheet:', err.message);
    return readFallback();
  }
}

async function writeListings(listings) {
  const sheets = await getSheetsClient();
  if (!sheets) return writeFallback(listings);

  try {
    // Build rows: header + data
    const rows = [HEADERS];
    listings.forEach(l => {
      rows.push(HEADERS.map(h => {
        let val = l[h];
        if (Array.isArray(val)) val = val.join(', ');
        if (val === null || val === undefined) val = '';
        return String(val);
      }));
    });

    // Clear existing data first (keep header)
    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId: GOOGLE_SHEET_ID,
      range: 'Listings!A:R'
    }).catch(() => ({ data: { values: [] } }));

    const existingRows = (existing.data.values || []).length;
    if (existingRows > 1) {
      await sheets.spreadsheets.values.clear({
        spreadsheetId: GOOGLE_SHEET_ID,
        range: `Listings!A2:R${existingRows}`
      });
    }

    // Write all rows starting from A1
    await sheets.spreadsheets.values.update({
      spreadsheetId: GOOGLE_SHEET_ID,
      range: 'Listings!A1',
      valueInputOption: 'USER_ENTERED',
      resource: { values: rows }
    });

    console.log(`  ✓ Wrote ${listings.length} listings to Google Sheet`);
    return { listings, lastUpdated: new Date().toISOString() };
  } catch (err) {
    console.error('  ✗ Failed to write to Google Sheet:', err.message);
    return writeFallback(listings);
  }
}

// Fallback: read from local JSON if Google Sheets is unavailable
function readFallback() {
  try {
    const dataFile = path.join(__dirname, 'data', 'listings.json');
    const raw = fs.readFileSync(dataFile, 'utf8');
    return JSON.parse(raw).listings || [];
  } catch (err) {
    console.warn('  ⚠ Fallback read failed:', err.message);
    return [];
  }
}

function writeFallback(listings) {
  const dataFile = path.join(__dirname, 'data', 'listings.json');
  const payload = { listings, lastUpdated: new Date().toISOString() };
  fs.writeFileSync(dataFile, JSON.stringify(payload, null, 2));
  return payload;
}

function mergeUnique(existing, fresh) {
  const seen = new Map();
  existing.forEach(l => seen.set(l.id, l));
  let added = 0;
  fresh.forEach(l => { if (!seen.has(l.id)) { seen.set(l.id, l); added++; } });
  return { listings: Array.from(seen.values()), added };
}

const SITES = ['property24', 'buyrentkenya', 'jumia', 'ghetto', 'hauzisha'];

// ----- Admin auth middleware -----
function checkAdmin(req, res, next) {
  if (req.headers['x-admin-password'] === 'admin') {
    next();
  } else {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
}

// ===== PUBLIC API ROUTES =====

app.get('/api/listings', async (req, res) => {
  try {
    const listings = await readListings();
    res.json({ ok: true, count: listings.length, listings });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/scrape', async (req, res) => {
  const sites = Array.isArray(req.body?.sites) && req.body.sites.length
    ? req.body.sites.filter(s => SITES.includes(s))
    : SITES;

  if (!process.env.APIFY_TOKEN || process.env.APIFY_TOKEN === 'your_apify_token_here') {
    return res.status(400).json({
      ok: false,
      error: 'APIFY_TOKEN not set. Copy .env.example to .env and add your Apify API token.'
    });
  }

  console.log(`\n[scrape] Starting scrape for: ${sites.join(', ')}`);
  const fresh = [];
  const errors = [];
  for (const site of sites) {
    try {
      console.log(`[scrape]   → ${site}...`);
      const items = await Scraper.fetchSite(site, { maxItems: 50 });
      console.log(`[scrape]     got ${items.length} listings`);
      fresh.push(...items);
    } catch (err) {
      console.error(`[scrape]   ✗ ${site} failed:`, err.message);
      errors.push({ site, error: err.message });
    }
  }

  const existing = await readListings();
  const { listings, added } = mergeUnique(existing, fresh);
  await writeListings(listings);

  res.json({
    ok: true,
    scraped: fresh.length,
    added,
    total: listings.length,
    lastUpdated: new Date().toISOString(),
    errors
  });
});

app.post('/api/scrape/:site', async (req, res) => {
  const site = req.params.site;
  if (!SITES.includes(site)) {
    return res.status(400).json({ ok: false, error: `Unknown site: ${site}. Allowed: ${SITES.join(', ')}` });
  }
  if (!process.env.APIFY_TOKEN || process.env.APIFY_TOKEN === 'your_apify_token_here') {
    return res.status(400).json({
      ok: false,
      error: 'APIFY_TOKEN not set. Copy .env.example to .env and add your Apify API token.'
    });
  }
  try {
    const items = await Scraper.fetchSite(site, { maxItems: 50 });
    const existing = await readListings();
    const { listings, added } = mergeUnique(existing, items);
    await writeListings(listings);
    res.json({ ok: true, site, scraped: items.length, added, total: listings.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/health', async (req, res) => {
  const listings = await readListings();
  res.json({
    ok: true,
    apifyConfigured: Boolean(process.env.APIFY_TOKEN && process.env.APIFY_TOKEN !== 'your_apify_token_here'),
    googleSheetsConfigured: fs.existsSync(credentialsPath),
    sites: SITES,
    listings: listings.length
  });
});

// ===== ADMIN AUTH =====

app.post('/api/admin/login', (req, res) => {
  if (req.body.password === 'admin') {
    res.json({ ok: true });
  } else {
    res.status(401).json({ ok: false, error: 'Invalid password' });
  }
});

// ===== ADMIN CRUD ROUTES =====

app.get('/api/admin/listings', checkAdmin, async (req, res) => {
  try {
    const listings = await readListings();
    res.json({ ok: true, listings });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/listings', checkAdmin, async (req, res) => {
  try {
    const listings = await readListings();
    const newList = {
      ...req.body,
      id: req.body.id || `admin-${Date.now()}`,
      price: Number(req.body.price) || 0,
      bedrooms: Number(req.body.bedrooms) || 0,
      bathrooms: Number(req.body.bathrooms) || 0,
      amenities: Array.isArray(req.body.amenities) ? req.body.amenities : [],
      posted: req.body.posted || new Date().toISOString().slice(0, 10)
    };
    listings.push(newList);
    await writeListings(listings);
    res.json({ ok: true, listing: newList });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.put('/api/admin/listings/:id', checkAdmin, async (req, res) => {
  try {
    const listings = await readListings();
    const index = listings.findIndex(l => l.id === req.params.id);
    if (index === -1) return res.status(404).json({ ok: false, error: 'Not found' });
    listings[index] = { ...listings[index], ...req.body };
    await writeListings(listings);
    res.json({ ok: true, listing: listings[index] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/admin/listings/:id', checkAdmin, async (req, res) => {
  try {
    let listings = await readListings();
    listings = listings.filter(l => l.id !== req.params.id);
    await writeListings(listings);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ----- 404 fallback -----
app.use('/api/*', (req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

// ----- Start -----
app.listen(PORT, HOST, async () => {
  console.log(`\n🏠 Nyumba Find server running!`);
  console.log(`   → App:    http://${HOST}:${PORT}/`);
  console.log(`   → Admin:  http://${HOST}:${PORT}/admin.html`);
  console.log(`   → API:    http://${HOST}:${PORT}/api/listings`);
  console.log(`   → Health: http://${HOST}:${PORT}/api/health`);

  // Test Google Sheets connection on startup
  const sheets = await getSheetsClient();
  if (sheets) {
    console.log(`   ✓ Google Sheets connected (ID: ${GOOGLE_SHEET_ID.slice(0, 12)}...)`);

    // Sync: ensure Google Sheet has the same listings as local data
    try {
      const gsListings = await readListings();
      if (gsListings.length === 0) {
        // Sheet is empty — push sample data into it
        const fallback = readFallback(); // read from local JSON
        if (fallback.length > 0) {
          console.log(`   📤 Pushing ${fallback.length} sample listings to Google Sheet...`);
          await writeListings(fallback); // write to Google Sheet
          console.log(`   ✓ ${fallback.length} listings synced to Google Sheet`);
        }
      } else {
        console.log(`   ${gsListings.length} listings already in Google Sheet`);
      }
    } catch (syncErr) {
      console.warn('   ⚠ Sync check failed:', syncErr.message);
    }
  } else {
    console.log(`   ⚠ Google Sheets not connected — using local JSON fallback`);
  }

  if (!process.env.APIFY_TOKEN || process.env.APIFY_TOKEN === 'your_apify_token_here') {
    console.log(`\n⚠️  APIFY_TOKEN not set — live scraping disabled.\n`);
  } else {
    console.log(`   ✓ Apify token loaded\n`);
  }
});
