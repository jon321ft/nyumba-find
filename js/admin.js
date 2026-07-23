/* ============================
   Nyumba Find — Admin JS
   ============================ */
( function() {
  const API = '/api/admin';
  let password = null;
  let listings = [];

  // DOM refs
  function $(id) { return document.getElementById(id); }

  const loginScreen = $('loginScreen');
  const dashboard = $('dashboard');
  const passwordInput = $('passwordInput');
  const loginBtn = $('loginBtn');
  const loginError = $('loginError');
  const logoutBtn = $('logoutBtn');
  const listingsBody = $('listingsBody');
  const loadingRow = $('loadingRow');
  const addBtn = $('addBtn');

  const modalOverlay = $('modalOverlay');
  const modalTitle = $('modalTitle');
  const modalCancel = $('modalCancel');
  const modalSave = $('modalSave');

  // Stats
  const statTotal = $('statTotal');
  const statRent = $('statRent');
  const statSale = $('statSale');
  const statSources = $('statSources');

  // Modal form fields
  const f = {
    id: null,
    title: $('editTitle'),
    location: $('editLocation'),
    area: $('editArea'),
    price: $('editPrice'),
    type: $('editType'),
    bedrooms: $('editBedrooms'),
    bathrooms: $('editBathrooms'),
    propertyType: $('editPropertyType'),
    amenities: $('editAmenities'),
    contact: $('editContact'),
    photo: $('editPhoto'),
    link: $('editLink'),
    source: $('editSource')
  };

  // ----- API Helper -----
  async function api(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (password) opts.headers['x-admin-password'] = password;
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(API + path, opts);
    return res.json();
  }

  // ----- Login -----
  async function doLogin() {
    const pw = passwordInput.value;
    if (!pw) { loginError.textContent = 'Please enter a password.'; return; }
    loginBtn.disabled = true;
    loginBtn.textContent = 'Logging in...';
    loginError.textContent = '';
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw })
      });
      const json = await res.json();
      if (json.ok) {
        password = pw;
        loginScreen.classList.add('hidden');
        dashboard.classList.remove('hidden');
        await loadListings();
      } else {
        loginError.textContent = 'Invalid password.';
      }
    } catch (err) {
      loginError.textContent = 'Server error: ' + err.message;
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Log In';
    }
  }

  loginBtn.addEventListener('click', doLogin);
  passwordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

  // ----- Logout -----
  logoutBtn.addEventListener('click', (e) => {
    e.preventDefault();
    password = null;
    dashboard.classList.add('hidden');
    loginScreen.classList.remove('hidden');
    passwordInput.value = '';
    loginError.textContent = '';
  });

  // ----- Load Listings -----
  async function loadListings() {
    loadingRow.classList.remove('hidden');
    const json = await api('GET', '/listings');
    loadingRow.classList.add('hidden');
    if (!json.ok) return;
    listings = json.listings || [];
    renderStats();
    renderTable();
  }

  // ----- Stats -----
  function renderStats() {
    const rent = listings.filter(l => l.type === 'rent').length;
    const sale = listings.filter(l => l.type === 'sale').length;
    const sources = new Set(listings.map(l => l.source)).size;
    statTotal.textContent = listings.length;
    statRent.textContent = rent;
    statSale.textContent = sale;
    statSources.textContent = sources;
  }

  // ----- Render Table -----
  function renderTable() {
    if (!listings.length) {
      listingsBody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:2rem;color:var(--gray-500);">No listings found. Click "+ Add New" to create one.</td></tr>';
      return;
    }
    listingsBody.innerHTML = listings.map(l => `
      <tr>
        <td style="font-family:monospace;font-size:0.7rem;">${escapeHtml(l.id).slice(0, 10)}</td>
        <td><strong>${escapeHtml(l.title || 'Untitled')}</strong></td>
        <td>${escapeHtml(l.location || '-')}</td>
        <td>${Number(l.price || 0).toLocaleString('en-KE')}</td>
        <td><span class="badge ${l.type === 'rent' ? 'badge-rent' : 'badge-sale'}">${l.type === 'rent' ? 'Rent' : 'Sale'}</span></td>
        <td>${l.bedrooms || 0}</td>
        <td style="font-size:0.7rem;">${escapeHtml(l.source || '-')}</td>
        <td>
          <button class="btn btn-sm btn-orange edit-btn" data-id="${l.id}" style="margin-right:0.25rem;">Edit</button>
          <button class="btn btn-sm btn-red delete-btn" data-id="${l.id}">Delete</button>
        </td>
      </tr>
    `).join('');

    // Bind edit buttons
    document.querySelectorAll('.edit-btn').forEach(btn => {
      btn.addEventListener('click', () => openEdit(btn.dataset.id));
    });
    // Bind delete buttons
    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', () => doDelete(btn.dataset.id));
    });
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }

  // ----- Add -----
  addBtn.addEventListener('click', () => openModal(null));

  function openModal(listing) {
    f.id = listing ? listing.id : null;
    modalTitle.textContent = listing ? 'Edit Listing' : 'Add New Listing';
    f.title.value = listing ? listing.title || '' : '';
    f.location.value = listing ? listing.location || '' : '';
    f.area.value = listing ? listing.area || '' : '';
    f.price.value = listing ? listing.price || '' : '';
    f.type.value = listing ? listing.type || 'rent' : 'rent';
    f.bedrooms.value = listing ? listing.bedrooms || '' : '';
    f.bathrooms.value = listing ? listing.bathrooms || '' : '';
    f.propertyType.value = listing ? listing.propertyType || '' : '';
    f.amenities.value = listing ? (listing.amenities || []).join(', ') : '';
    f.contact.value = listing ? listing.contact || '' : '';
    f.photo.value = listing ? listing.photo || '' : '';
    f.link.value = listing ? listing.link || '' : '';
    f.source.value = listing ? listing.source || '' : '';
    modalOverlay.classList.add('active');
  }

  function openEdit(id) {
    const listing = listings.find(l => l.id === id);
    if (listing) openModal(listing);
  }

  // ----- Modal Actions -----
  modalCancel.addEventListener('click', () => modalOverlay.classList.remove('active'));

  modalSave.addEventListener('click', async () => {
    const data = {
      title: f.title.value,
      location: f.location.value,
      area: f.area.value,
      price: Number(f.price.value) || 0,
      type: f.type.value,
      bedrooms: Number(f.bedrooms.value) || 0,
      bathrooms: Number(f.bathrooms.value) || 0,
      propertyType: f.propertyType.value,
      amenities: f.amenities.value.split(',').map(s => s.trim()).filter(Boolean),
      contact: f.contact.value,
      photo: f.photo.value,
      link: f.link.value,
      source: f.source.value || 'manual'
    };

    let result;
    if (f.id) {
      result = await api('PUT', `/listings/${f.id}`, data);
    } else {
      result = await api('POST', '/listings', data);
    }

    if (result.ok) {
      modalOverlay.classList.remove('active');
      await loadListings();
    } else {
      alert('Save failed: ' + (result.error || 'Unknown error'));
    }
  });

  // ----- Delete -----
  async function doDelete(id) {
    const listing = listings.find(l => l.id === id);
    if (!confirm(`Delete "${listing?.title || 'this listing'}"? This cannot be undone.`)) return;
    const result = await api('DELETE', `/listings/${id}`);
    if (result.ok) {
      await loadListings();
    } else {
      alert('Delete failed: ' + (result.error || 'Unknown error'));
    }
  }

  // Close modal on overlay click
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) modalOverlay.classList.remove('active');
  });
})();