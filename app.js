const state = { settings: {}, listings: [], lat: null, lng: null, radius: '' };

const db = window.pgSupabase;

document.addEventListener('DOMContentLoaded', async function () {
  if (!db) return showMessage('The live database client is not configured yet.');
  wireHomeEvents();
  await loadSettings();
  await loadListings();
});

async function loadSettings() {
  const result = await db.from('business_settings').select('key,value').eq('is_public', true);
  if (result.error) return;
  state.settings = Object.fromEntries((result.data || []).map(function (row) { return [row.key, row.value]; }));
  const phone = state.settings.business_phone || '';
  const wa = state.settings.whatsapp_number || phone;
  const instagram = state.settings.instagram_url || '#';
  const phoneNode = document.querySelector('#footer-phone');
  const waNode = document.querySelector('#footer-whatsapp');
  const igNode = document.querySelector('#footer-instagram');
  if (phoneNode) phoneNode.href = phone ? 'tel:' + phone.replace(/\s/g, '') : '#';
  if (waNode) waNode.href = wa ? 'https://wa.me/' + wa.replace(/\D/g, '') : '#';
  if (igNode) igNode.href = instagram;
}

function wireHomeEvents() {
  document.querySelector('#search-form').addEventListener('submit', function (event) { event.preventDefault(); loadListings(); });
  document.querySelector('#use-location').addEventListener('click', useLocation);
  document.querySelectorAll('.filter-chip').forEach(function (button) { button.addEventListener('click', function () { document.querySelectorAll('.filter-chip').forEach(function (item) { item.classList.remove('active'); }); button.classList.add('active'); state.radius = button.dataset.radius || ''; renderListings(); }); });
  document.querySelector('#food-filter').addEventListener('change', renderListings);
  document.querySelectorAll('.view-button').forEach(function (button) { button.addEventListener('click', function () { document.querySelectorAll('.view-button').forEach(function (item) { item.classList.remove('active'); }); button.classList.add('active'); document.querySelector('#results-layout').classList.toggle('map-mode', button.dataset.view === 'map'); }); });
  document.querySelector('#enquiry-form').addEventListener('submit', submitEnquiry);
  document.querySelectorAll('[data-close-modal]').forEach(function (item) { item.addEventListener('click', closeListingModal); });
  document.querySelectorAll('[data-close-enquiry]').forEach(function (item) { item.addEventListener('click', closeEnquiryModal); });
}

async function loadListings() {
  const result = await db.from('pg_listings').select('*').eq('is_published', true).eq('is_active', true).eq('approval_status', 'approved').order('is_featured', { ascending: false }).order('created_at', { ascending: false });
  if (result.error) return showMessage('Listings could not be loaded right now.');
  state.listings = result.data || [];
  renderListings();
}

function filteredListings() {
  const form = new FormData(document.querySelector('#search-form'));
  const search = String(form.get('search') || '').toLowerCase().trim();
  const gender = String(form.get('gender') || 'Any');
  const sharing = String(form.get('sharing') || 'Any');
  const maxRent = Number(form.get('maxRent') || 0);
  const foodOnly = document.querySelector('#food-filter').checked;
  return state.listings.filter(function (item) {
    const text = [item.name, item.area, item.address, item.description, item.amenities].join(' ').toLowerCase();
    if (search && text.indexOf(search) < 0) return false;
    if (gender !== 'Any' && item.gender !== gender && item.gender !== 'Any') return false;
    if (sharing !== 'Any' && item.sharing !== sharing && item.sharing !== 'Any') return false;
    if (maxRent && Number(item.monthly_rent) > maxRent) return false;
    if (foodOnly && !item.food_available) return false;
    if (state.lat !== null && state.lng !== null && state.radius) {
      const distance = distanceKm(state.lat, state.lng, Number(item.latitude), Number(item.longitude));
      if (Number.isFinite(distance) && distance > Number(state.radius)) return false;
    }
    return true;
  }).map(function (item) {
    return Object.assign({}, item, { distanceKm: state.lat !== null && item.latitude && item.longitude ? distanceKm(state.lat, state.lng, Number(item.latitude), Number(item.longitude)) : null });
  }).sort(function (a, b) { if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm; return 0; });
}

function renderListings() {
  const items = filteredListings();
  const grid = document.querySelector('#listing-grid');
  document.querySelector('#results-title').textContent = items.length + ' option' + (items.length === 1 ? '' : 's') + ' available';
  if (!items.length) { grid.innerHTML = '<div class="notice">No matching PGs are available right now. Send an enquiry and we will help you search manually.</div>'; return; }
  grid.innerHTML = items.map(function (item) {
    return '<article class="listing-card"><div class="listing-visual">' + (item.is_featured ? '<span class="featured-tag">Featured</span>' : '') + '<span class="verified-tag">✓ Verified partner</span><span class="placeholder-label">Property photo pending verification</span></div><div class="listing-body"><div class="listing-top"><div><h3>' + esc(item.name) + '</h3><div class="listing-area">⌖ ' + esc(item.area) + (item.distanceKm !== null ? ' · ' + item.distanceKm.toFixed(1) + ' km away' : '') + '</div></div><div class="rent">₹' + formatMoney(item.monthly_rent) + '<small>/ month</small></div></div><div class="listing-meta"><span class="meta-chip">' + esc(item.gender) + '</span><span class="meta-chip">' + esc(item.sharing) + '</span><span class="meta-chip">' + (item.ac_available ? 'AC' : 'Non-AC') + '</span><span class="meta-chip">' + (item.food_available ? 'Food' : 'No food') + '</span><span class="meta-chip">' + item.available_beds + ' beds</span></div><div class="listing-footer"><button class="small-button" data-view-listing="' + item.id + '">View details</button><button class="small-button primary" data-enquire-listing="' + item.id + '">Enquire</button></div></div></article>';
  }).join('');
  grid.querySelectorAll('[data-view-listing]').forEach(function (button) { button.addEventListener('click', function () { showListing(button.dataset.viewListing); }); });
  grid.querySelectorAll('[data-enquire-listing]').forEach(function (button) { button.addEventListener('click', function () { openEnquiry(button.dataset.enquireListing); }); });
}

function showListing(id) {
  const item = state.listings.find(function (listing) { return String(listing.id) === String(id); });
  if (!item) return;
  const phone = (state.settings.business_phone || '').replace(/\s/g, '');
  const wa = (state.settings.whatsapp_number || state.settings.business_phone || '').replace(/\D/g, '');
  const message = encodeURIComponent('Hello Ahmedabad PG Connect, I am interested in ' + item.name + ' (' + item.area + '), listing ID ' + item.id + '. Please share current availability.');
  const directions = item.latitude && item.longitude ? '<a class="btn btn-ghost" target="_blank" rel="noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=' + item.latitude + ',' + item.longitude + '">Directions</a>' : '';
  document.querySelector('#modal-content').innerHTML = '<div class="detail-top"><div><span class="eyebrow">' + esc(item.gender) + ' accommodation</span><h2 id="modal-title">' + esc(item.name) + '</h2><p class="listing-area">⌖ ' + esc(item.address || item.area) + '</p></div><div class="rent">₹' + formatMoney(item.monthly_rent) + '<small>/ month</small></div></div><div class="listing-visual" style="margin-top:18px;border-radius:14px"><span class="placeholder-label">Property photo pending verification</span></div><p class="detail-description">' + esc(item.description || 'Ask us for current room details and visit timing.') + '</p><div class="detail-boxes"><div class="detail-box"><small>Available beds</small><strong>' + item.available_beds + '</strong></div><div class="detail-box"><small>Deposit</small><strong>₹' + formatMoney(item.security_deposit) + '</strong></div><div class="detail-box"><small>Last update</small><strong>' + new Date(item.last_availability_update_at).toLocaleDateString() + '</strong></div></div><p class="muted"><strong>Facilities:</strong> ' + esc(item.amenities || 'Details available on enquiry') + '</p><div class="detail-actions"><button class="btn btn-primary" data-modal-enquire="' + item.id + '">Submit enquiry</button><a class="btn btn-ghost" target="_blank" rel="noreferrer" href="https://wa.me/' + wa + '?text=' + message + '">WhatsApp enquiry</a><a class="btn btn-ghost" href="tel:' + phone + '">Call Ahmedabad PG Connect</a>' + directions + '</div>';
  document.querySelector('#listing-modal').classList.remove('hidden');
  document.querySelector('[data-modal-enquire]').addEventListener('click', function () { closeListingModal(); openEnquiry(id); });
}

function openEnquiry(id) { document.querySelector('#enquiry-form [name="listingId"]').value = id || ''; document.querySelector('#enquiry-modal').classList.remove('hidden'); }
function closeListingModal() { document.querySelector('#listing-modal').classList.add('hidden'); }
function closeEnquiryModal() { document.querySelector('#enquiry-modal').classList.add('hidden'); }

async function submitEnquiry(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const code = 'PG-' + new Date().getFullYear() + '-' + String(Date.now()).slice(-7);
  const payload = { public_code: code, student_name: form.get('studentName'), mobile: form.get('mobile'), whatsapp: form.get('whatsapp') || '', email: form.get('email') || '', preferred_area: form.get('preferredArea') || '', gender: form.get('gender') || 'Any', occupation: form.get('occupation') || 'Student', budget: form.get('budget') ? Number(form.get('budget')) : null, sharing: form.get('sharing') || 'Any', food_required: false, ac_required: false, move_in_date: form.get('moveInDate') || null, listing_id: form.get('listingId') ? Number(form.get('listingId')) : null, additional_requirements: form.get('additionalRequirements') || '', source: 'website', consent: form.get('consent') === 'on' };
  const result = document.querySelector('#enquiry-result');
  const response = await db.from('enquiries').insert(payload).select('public_code').single();
  result.className = 'full form-result ' + (response.error ? 'error' : '');
  result.textContent = response.error ? 'Unable to submit enquiry. Please call us directly.' : 'Enquiry submitted. Your ID is ' + response.data.public_code + '.';
  if (!response.error) event.target.reset();
}

function useLocation() {
  if (!navigator.geolocation) return showMessage('Location is not supported by this browser. Search by area instead.');
  navigator.geolocation.getCurrentPosition(function (position) { state.lat = position.coords.latitude; state.lng = position.coords.longitude; showMessage('Showing PGs nearest to your current location.'); renderListings(); }, function () { showMessage('Location permission was not granted. You can continue with manual area search.'); });
}
function showMessage(message) { const node = document.querySelector('#search-message'); node.textContent = message; node.classList.remove('hidden'); }
function distanceKm(lat1, lon1, lat2, lon2) { if (!Number.isFinite(lat2) || !Number.isFinite(lon2)) return Infinity; const rad = Math.PI / 180; const dLat = (lat2 - lat1) * rad; const dLon = (lon2 - lon1) * rad; const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2); return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); }
function formatMoney(value) { return new Intl.NumberFormat('en-IN').format(Number(value || 0)); }
function esc(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (character) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]; }); }
