/* ============================
   Nyumba Find — Main App Logic
   ============================ */

const App = (() => {
  // ----- STATE -----
  let state = {
    listings: [],
    filtered: [],
    favourites: JSON.parse(localStorage.getItem('nyumba_favourites') || '[]'),
    currentView: 'grid',       // 'grid' | 'map' | 'favourites'
    filters: {
      search: '',
      type: 'all',
      location: 'all',
      bedrooms: 0,
      minPrice: null,
      maxPrice: null
    },
    sort: 'newest',
    map: null,
    markers: []
  };

  // ----- DOM REFS -----
  const $ = (id) => document.getElementById(id);

  // ----- INIT -----
  async function init() {
    await loadListings();
    bindEvents();
    applyFiltersAndRender();
    showToast(`Loaded ${state.listings.length} listings`);
  }

  // ----- DATA LOADING -----
  async function loadListings() {
    // 1) Try the backend API (has the freshest merged data)
    try {
      const res = await fetch('/api/listings');
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.listings)) {
          state.listings = json.listings;
          return;
        }
      }
    } catch (e) { /* fall through */ }
    // 2) Try the static JSON file
    try {
      const res = await fetch('data/listings.json');
      if (res.ok) {
        const json = await res.json();
        state.listings = json.listings || [];
        return;
      }
    } catch (e) { /* fall through */ }
    // 3) Embedded sample data (offline fallback)
    state.listings = SAMPLE_LISTINGS;
  }

  // ----- EVENTS -----
  function bindEvents() {
    $('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      readFilters();
      applyFiltersAndRender();
    });

    $('resetBtn').addEventListener('click', () => {
      $('searchInput').value = '';
      $('typeFilter').value = 'all';
      $('locationFilter').value = 'all';
      $('bedroomsFilter').value = '0';
      $('minPrice').value = '';
      $('maxPrice').value = '';
      state.filters = { search: '', type: 'all', location: 'all', bedrooms: 0, minPrice: null, maxPrice: null };
      applyFiltersAndRender();
    });

    $('sortBy').addEventListener('change', (e) => {
      state.sort = e.target.value;
      applyFiltersAndRender();
    });

    document.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(link.dataset.view);
      });
    });

    $('scrapeBtn').addEventListener('click', async () => {
      $('scrapeBtn').disabled = true;
      $('scrapeBtn').textContent = '⏳ Scraping...';
      try {
        const result = await Scraper.run();
        if (!result || !result.ok) {
          showToast(result?.error || 'Scrape failed', true);
          return;
        }
        if (result.added > 0) {
          // Reload from /api/listings to get the merged data
          await loadListings();
          applyFiltersAndRender();
          showToast(`Added ${result.added} new listings (${result.total} total)`);
        } else if (result.scraped > 0) {
          showToast(`Found ${result.scraped} listings, all duplicates`, true);
        } else {
          showToast('No new listings found', true);
        }
      } catch (err) {
        showToast('Scrape failed: ' + err.message, true);
      } finally {
        $('scrapeBtn').disabled = false;
        $('scrapeBtn').textContent = '🔄 Scrape Now';
      }
    });
  }

  function readFilters() {
    state.filters.search = $('searchInput').value.trim().toLowerCase();
    state.filters.type = $('typeFilter').value;
    state.filters.location = $('locationFilter').value;
    state.filters.bedrooms = parseInt($('bedroomsFilter').value, 10) || 0;
    state.filters.minPrice = parseFloat($('minPrice').value) || null;
    state.filters.maxPrice = parseFloat($('maxPrice').value) || null;
  }

  function mergeListings(existing, fresh) {
    const map = new Map(existing.map((l) => [l.id, l]));
    fresh.forEach((l) => { if (!map.has(l.id)) map.set(l.id, l); });
    return Array.from(map.values());
  }

  // ----- FILTER + SORT -----
  function applyFiltersAndRender() {
    let list = state.currentView === 'favourites'
      ? state.listings.filter((l) => state.favourites.includes(l.id))
      : [...state.listings];

    const f = state.filters;
    list = list.filter((l) => {
      if (f.search) {
        const hay = `${l.title} ${l.location} ${l.area} ${(l.amenities || []).join(' ')}`.toLowerCase();
        if (!hay.includes(f.search)) return false;
      }
      if (f.type !== 'all' && l.type !== f.type) return false;
      if (f.location !== 'all' && l.area !== f.location) return false;
      if (f.bedrooms > 0 && (l.bedrooms || 0) < f.bedrooms) return false;
      if (f.minPrice != null && l.price < f.minPrice) return false;
      if (f.maxPrice != null && l.price > f.maxPrice) return false;
      return true;
    });

    list = sortListings(list, state.sort);
    state.filtered = list;
    render();
  }

  function sortListings(list, by) {
    const sorted = [...list];
    if (by === 'cheapest') sorted.sort((a, b) => a.price - b.price);
    else if (by === 'expensive') sorted.sort((a, b) => b.price - a.price);
    else if (by === 'bedrooms') sorted.sort((a, b) => (b.bedrooms || 0) - (a.bedrooms || 0));
    else sorted.sort((a, b) => new Date(b.posted) - new Date(a.posted)); // newest
    return sorted;
  }

  // ----- VIEW SWITCHING -----
  function switchView(view) {
    state.currentView = view;
    document.querySelectorAll('.nav-link').forEach((l) => l.classList.toggle('active', l.dataset.view === view));

    if (view === 'map') {
      $('gridView').classList.add('hidden');
      $('mapView').classList.remove('hidden');
      // give the map a tick to render properly
      setTimeout(() => { if (!state.map) initMap(); else state.map.invalidateSize(); renderMap(); }, 50);
    } else {
      $('mapView').classList.add('hidden');
      $('gridView').classList.remove('hidden');
      applyFiltersAndRender();
    }
  }

  // ----- RENDER GRID -----
  function render() {
    renderGrid();
    $('resultCount').textContent = `${state.filtered.length} listing${state.filtered.length !== 1 ? 's' : ''}`;
    $('favCount').textContent = state.favourites.length;
    if (state.map) renderMap();
  }

  function renderGrid() {
    const grid = $('listingsGrid');
    const empty = $('emptyState');

    if (state.filtered.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    grid.innerHTML = state.filtered.map(cardHTML).join('');
  }

  function cardHTML(l) {
    const isFav = state.favourites.includes(l.id);
    const priceStr = formatPrice(l);
    const amenities = (l.amenities || []).slice(0, 4)
      .map((a) => `<span class="amenity-tag">${a}</span>`).join('');
    const waLink = buildWhatsAppLink(l);
    const fallbackPhoto = 'https://via.placeholder.com/600x400/1B5E20/FFFFFF?text=Nyumba+Find';

    return `
      <article class="listing-card" data-id="${l.id}">
        <div style="position:relative;">
          <img class="listing-photo"
               src="${l.photo || fallbackPhoto}"
               alt="${escapeHtml(l.title)}"
               onerror="this.onerror=null;this.src='${fallbackPhoto}';" />
          <span class="badge ${l.type === 'rent' ? 'badge-rent' : 'badge-sale'}">${l.type === 'rent' ? 'For Rent' : 'For Sale'}</span>
          <button class="fav-btn ${isFav ? 'active' : ''}" data-fav="${l.id}" title="Save to favourites">
            ${isFav ? '★' : '☆'}
          </button>
        </div>
        <div class="listing-body">
          <div class="listing-price">${priceStr}</div>
          <h3 class="listing-title">${escapeHtml(l.title)}</h3>
          <div class="listing-location">📍 ${escapeHtml(l.location)}</div>
          <div class="listing-meta">
            ${l.bedrooms != null ? `<span>🛏️ ${l.bedrooms} Bed</span>` : ''}
            ${l.bathrooms != null ? `<span>🚿 ${l.bathrooms} Bath</span>` : ''}
            <span>🏠 ${escapeHtml(l.propertyType || 'Property')}</span>
          </div>
          <div class="listing-amenities">${amenities}</div>
          <div class="listing-footer">
            <span class="listing-source">via ${escapeHtml(l.source || 'unknown')}</span>
            <a href="${waLink}" target="_blank" rel="noopener" class="btn-whatsapp">💬 WhatsApp</a>
          </div>
        </div>
      </article>
    `;
  }

  // Delegate favourite button clicks
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fav]');
    if (btn) {
      e.preventDefault();
      toggleFavourite(btn.dataset.fav);
    }
  });

  function toggleFavourite(id) {
    if (state.favourites.includes(id)) {
      state.favourites = state.favourites.filter((f) => f !== id);
      showToast('Removed from favourites');
    } else {
      state.favourites.push(id);
      showToast('Saved to favourites ⭐');
    }
    localStorage.setItem('nyumba_favourites', JSON.stringify(state.favourites));
    if (state.currentView === 'favourites') applyFiltersAndRender();
    else render();
  }

  // ----- MAP -----
  function initMap() {
    state.map = L.map('map').setView([-1.2864, 36.8172], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(state.map);
  }

  function renderMap() {
    if (!state.map) return;
    // clear old markers
    state.markers.forEach((m) => state.map.removeLayer(m));
    state.markers = [];
    const bounds = [];
    state.filtered.forEach((l) => {
      if (l.lat == null || l.lng == null) return;
      const m = L.marker([l.lat, l.lng]).addTo(state.map);
      m.bindPopup(popupHTML(l));
      state.markers.push(m);
      bounds.push([l.lat, l.lng]);
    });
    if (bounds.length) state.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
  }

  function popupHTML(l) {
    return `
      <div class="popup-content">
        <img src="${l.photo || ''}" alt="" onerror="this.style.display='none';" />
        <h4>${formatPrice(l)}</h4>
        <p><strong>${escapeHtml(l.title)}</strong></p>
        <p>📍 ${escapeHtml(l.location)}</p>
        <p>🛏️ ${l.bedrooms} Bed • 🚿 ${l.bathrooms} Bath</p>
        <a href="${escapeHtml(l.link || '#')}" target="_blank" rel="noopener">View original listing →</a>
      </div>
    `;
  }

  // ----- HELPERS -----
  function formatPrice(l) {
    const num = l.price || 0;
    if (l.type === 'rent') return `KSh ${num.toLocaleString('en-KE')}/mo`;
    return `KSh ${num.toLocaleString('en-KE')}`;
  }

  function buildWhatsAppLink(l) {
    const phone = (l.contact || '').replace(/[^0-9]/g, '');
    const intlPhone = phone.startsWith('0') ? '254' + phone.slice(1) : phone;
    const msg = encodeURIComponent(`Hi, I'm interested in your listing: ${l.title} (${formatPrice(l)}). ${l.link || ''}`);
    return `https://wa.me/${intlPhone}?text=${msg}`;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  let toastTimer;
  function showToast(msg, isError = false) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('error', isError);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
  }

  // ----- BOOT -----
  document.addEventListener('DOMContentLoaded', init);

  return { init };
})();
