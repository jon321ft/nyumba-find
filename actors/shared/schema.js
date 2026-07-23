/**
 * Shared listing schema for all Nyumba Find actors.
 * Every site-specific scraper outputs objects in this shape,
 * so the parent app can merge data from any source.
 */

const Listing = {
  // Required fields
  id: '',                  // Unique ID (we use URL hash for dedup)
  title: '',
  location: '',            // Full address, e.g. "Kilimani, Nairobi"
  area: '',                // Short area, e.g. "Kilimani"
  price: 0,                // Numeric, in KES
  currency: 'KES',
  type: 'rent',            // 'rent' or 'sale'
  bedrooms: 0,
  bathrooms: 0,
  propertyType: '',        // 'Apartment', 'House', 'Bedsitter', etc.

  // Optional
  amenities: [],
  contact: '',             // Phone number, no spaces
  link: '',                // Original listing URL
  source: '',              // e.g. 'property24.co.ke'
  photo: '',               // First/main photo URL
  lat: null,               // Latitude (if available)
  lng: null,               // Longitude (if available)
  posted: ''               // ISO date 'YYYY-MM-DD'
};

/**
 * Normalize raw scraped data into our Listing schema.
 * Handles the field-name variations across all 5 sites.
 */
function normalize(raw, source) {
  const url = raw.url || raw.link || '';
  const id = raw.id || (url ? hashString(url) : `${source}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Price can be "KSh 45,000", "45,000", 45000, etc.
  const price = parsePrice(raw.price);

  // Type detection
  const typeStr = (raw.type || raw.listingType || '').toLowerCase();
  let type = 'rent';
  if (/sale|buy|for\s*sale/.test(typeStr) || /sale|buy|for\s*sale/.test(raw.title || '')) {
    type = 'sale';
  }

  // Location split: "Kileleshwa, Nairobi" → area: "Kileleshwa", location: "Kileleshwa, Nairobi"
  const location = (raw.location || raw.address || '').trim();
  const area = (raw.area || location.split(',')[0].trim() || 'Unknown').trim();

  return {
    id,
    title: cleanText(raw.title || raw.name || 'Untitled listing'),
    location: location || 'Unknown',
    area,
    price,
    currency: raw.currency || 'KES',
    type,
    bedrooms: parseInt(raw.bedrooms || raw.beds || 0, 10) || 0,
    bathrooms: parseInt(raw.bathrooms || raw.baths || 0, 10) || 0,
    propertyType: cleanText(raw.propertyType || raw.houseType || 'Property'),
    amenities: Array.isArray(raw.amenities) ? raw.amenities : [],
    contact: cleanPhone(raw.contact || raw.phone || ''),
    link: url,
    source,
    photo: Array.isArray(raw.photos) ? raw.photos[0] : (raw.photo || raw.image || ''),
    lat: parseFloat(raw.lat || raw.latitude) || null,
    lng: parseFloat(raw.lng || raw.longitude) || null,
    posted: raw.posted || raw.date || new Date().toISOString().slice(0, 10)
  };
}

function parsePrice(p) {
  if (typeof p === 'number') return p;
  if (!p) return 0;
  const cleaned = String(p).replace(/[^\d.]/g, '');
  return parseFloat(cleaned) || 0;
}

function cleanText(t) {
  return String(t || '').replace(/\s+/g, ' ').trim();
}

function cleanPhone(p) {
  return String(p || '').replace(/[^\d+]/g, '');
}

function hashString(str) {
  // Simple stable hash for IDs
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

module.exports = { Listing, normalize, parsePrice, cleanText, cleanPhone, hashString };
