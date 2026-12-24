const appState = { settings: {}, listings: [], lat: null, lng: null, radius: '', googleMap: null, markers: [] };

document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  wireHomeEvents();
  await loadListings();
});

async function loadSettings() {
  const response = await fetch('/api/settings/public');
  appState.settings = await response.json();
  const phone = appState.settings.phone || '';
  const wa = appState.settings.whatsapp || phone.replace(/\D/g, '');
  document.querySelector('#footer-phone').href = phone ? `tel:${phone.replace(/\s/g, '')}` : '#';
  document.querySelector('#footer-whatsapp').href = wa ? `https://wa.me/${wa.replace(/\D/g, '')}` : '#';
  document.querySelector('#footer-instagram').href = appState.settings.instagram || '#';
}

function wireHomeEvents() {
  document.querySelector('#search-form').addEventListener('submit', event => { event.preventDefault(); loadListings(); });
  document.querySelector('#use-location').addEventListener('click', useLocation);
  document.querySelectorAll('.filter-chip').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.filter-chip').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    appState.radius = button.dataset.radius || '';
    loadListings();
  }));
  document.querySelector('#food-filter').addEventListener('change', loadListings);
  document.querySelectorAll('.view-button').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.view-button').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    document.querySelector('#results-layout').classList.toggle('map-mode', button.dataset.view === 'map');
  }));
  document.querySelector('#enquiry-form').addEventListener('submit', submitEnquiry);
  document.querySelectorAll('[data-close-modal]').forEach(item => item.addEventListener('click', closeListingModal));
  document.querySelectorAll('[data-close-enquiry]').forEach(item => item.addEventListener('click', closeEnquiryModal));
}

async function loadListings() {
  const form = new FormData(document.querySelector('#search-form'));
  const params = new URLSearchParams();
  for (const [key, value] of form.entries()) if (value) params.set(key, value);
  if (document.querySelector('#food-filter').checked) params.set('food', 'Yes');
  if (appState.lat !== null && appState.lng !== null) { params.set('lat', appState.lat); params.set('lng', appState.lng); }
  if (appState.radius) params.set('radius', appState.radius);
  const response = await fetch(`/api/listings?${params.toString()}`);
  appState.listings = await response.json();
  document.querySelector('#results-title').textContent = `${appState.listings.length} option${appState.listings.length === 1 ? '' : 's'} available`;
  renderListings();
  renderGoogleMap();
}

function renderListings() {
  const grid = document.querySelector('#listing-grid');
  if (!appState.listings.length) { grid.innerHTML = '<div class="notice">No matching PGs are available right now. Send an enquiry and we will help you search manually.</div>'; return; }
  grid.innerHTML = appState.listings.map(listing => `
    <article class="listing-card">
      <div class="listing-visual">${listing.isFeatured ? '<span class="featured-tag">Featured</span>' : ''}<span class="verified-tag">✓ Partner listing</span><span class="placeholder-label">Property photos pending admin verification</span></div>
      <div class="listing-body"><div class="listing-top"><div><h3>${escapeHtml(listing.name)}</h3><div class="listing-area">⌖ ${escapeHtml(listing.area)}${listing.distanceKm ? ` · ${listing.distanceKm.toFixed(1)} km away` : ''}</div></div><div class="rent">₹${formatNumber(listing.monthlyRent)}<small>/ month</small></div></div>
      <div class="listing-meta"><span class="meta-chip">${escapeHtml(listing.gender)}</span><span class="meta-chip">${escapeHtml(listing.sharing)}</span><span class="meta-chip">${listing.acAvailable ? 'AC' : 'Non-AC'}</span><span class="meta-chip">${listing.foodAvailable ? 'Food' : 'No food'}</span><span class="meta-chip">${listing.availableBeds} beds</span></div>
      <div class="listing-footer"><button class="small-button" data-view-listing="${listing.id}">View details</button><button class="small-button primary" data-enquire-listing="${listing.id}">Enquire</button></div></div>
    </article>`).join('');
  grid.querySelectorAll('[data-view-listing]').forEach(button => button.addEventListener('click', () => showListing(button.dataset.viewListing)));
  grid.querySelectorAll('[data-enquire-listing]').forEach(button => button.addEventListener('click', () => openEnquiry(button.dataset.enquireListing)));
}

async function showListing(id) {
  const response = await fetch(`/api/listings/${id}`);
  if (!response.ok) return;
  const listing = await response.json();
  const message = encodeURIComponent(`Hello Ahmedabad PG Connect, I am interested in ${listing.name} (${listing.area}), listing ID ${listing.id}. Please share current availability.`);
  const wa = appState.settings.whatsapp || '';
  document.querySelector('#modal-content').innerHTML = `<div class="detail-top"><div><span class="eyebrow">${escapeHtml(listing.gender)} accommodation</span><h2 id="modal-title">${escapeHtml(listing.name)}</h2><p class="listing-area">⌖ ${escapeHtml(listing.address)}</p></div><div class="rent">₹${formatNumber(listing.monthlyRent)}<small>/ month</small></div></div><div class="listing-visual" style="margin-top:18px;border-radius:14px"><span class="placeholder-label">Property photos pending admin verification</span></div><p class="detail-description">${escapeHtml(listing.description)}</p><div class="detail-boxes"><div class="detail-box"><small>Available beds</small><strong>${listing.availableBeds}</strong></div><div class="detail-box"><small>Deposit</small><strong>₹${formatNumber(listing.securityDeposit)}</strong></div><div class="detail-box"><small>Updated</small><strong>${new Date(listing.lastAvailabilityUpdateAt).toLocaleDateString()}</strong></div></div><p class="muted"><strong>Facilities:</strong> ${escapeHtml(listing.amenities || 'Details available on enquiry')}</p><div class="detail-actions"><button class="btn btn-primary" data-modal-enquire="${listing.id}">Submit enquiry</button>${wa ? `<a class="btn btn-ghost" target="_blank" rel="noreferrer" href="https://wa.me/${wa.replace(/\D/g, '')}?text=${message}">WhatsApp enquiry</a>` : ''}<a class="btn btn-ghost" href="tel:${(appState.settings.phone || '').replace(/\s/g, '')}">Call Ahmedabad PG Connect</a></div>`;
  document.querySelector('#listing-modal').classList.remove('hidden');
  document.querySelector('[data-modal-enquire]').addEventListener('click', () => { closeListingModal(); openEnquiry(id); });
}

function openEnquiry(id) { document.querySelector('#enquiry-form [name="listingId"]').value = id || ''; document.querySelector('#enquiry-modal').classList.remove('hidden'); }
function closeListingModal() { document.querySelector('#listing-modal').classList.add('hidden'); }
function closeEnquiryModal() { document.querySelector('#enquiry-modal').classList.add('hidden'); }

async function submitEnquiry(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const payload = Object.fromEntries(form.entries());
  payload.listingId = payload.listingId ? Number(payload.listingId) : null;
  payload.budget = payload.budget ? Number(payload.budget) : null;
  payload.consent = form.get('consent') === 'on';
  payload.foodRequired = false;
  payload.acRequired = false;
  const result = document.querySelector('#enquiry-result');
  const response = await fetch('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await response.json();
  result.className = `full form-result ${response.ok ? '' : 'error'}`;
  result.textContent = response.ok ? `${data.message} Your enquiry ID is ${data.enquiryId}.` : (data.error || 'Unable to submit enquiry.');
  if (response.ok) event.target.reset();
}

function useLocation() {
  if (!navigator.geolocation) { showMessage('Location is not supported by this browser. Search by area instead.'); return; }
  navigator.geolocation.getCurrentPosition(position => { appState.lat = position.coords.latitude; appState.lng = position.coords.longitude; showMessage('Showing PGs nearest to your current location.'); loadListings(); }, () => showMessage('Location permission was not granted. You can continue with manual area search.'));
}

function showMessage(message) { const node = document.querySelector('#search-message'); node.textContent = message; node.classList.remove('hidden'); }

function renderGoogleMap() {
  const mapNode = document.querySelector('#map');
  if (!appState.settings.googleMapsBrowserApiKey) { mapNode.innerHTML = '<div class="map-placeholder"><span>⌖</span><strong>Map view</strong><p>Add a Google Maps browser key in appsettings.json to enable the interactive map. Your PG database search already works without it.</p></div>'; return; }
  if (!window.google) {
    window.initAhmedabadPgMap = () => renderGoogleMap();
    const script = document.createElement('script'); script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(appState.settings.googleMapsBrowserApiKey)}&callback=initAhmedabadPgMap`; script.async = true; script.defer = true; document.head.appendChild(script); return;
  }
  mapNode.innerHTML = '<div class="google-map"></div>';
  const center = appState.lat !== null ? { lat: appState.lat, lng: appState.lng } : { lat: 23.0225, lng: 72.5714 };
  appState.googleMap = new google.maps.Map(mapNode.firstElementChild, { center, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
  appState.markers.forEach(marker => marker.setMap(null)); appState.markers = [];
  appState.listings.forEach(listing => { const marker = new google.maps.Marker({ position: { lat: listing.latitude, lng: listing.longitude }, map: appState.googleMap, title: listing.name }); marker.addListener('click', () => showListing(listing.id)); appState.markers.push(marker); });
}

function formatNumber(value) { return new Intl.NumberFormat('en-IN').format(value); }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[character])); }
