const directoryState = {
  settings: {},
  listings: [],
  images: [],
  contacts: [],
  areas: [],
  lat: null,
  lng: null,
  radius: '',
  mode: 'all',
  category: 'all',
  page: 1,
  pageSize: 6,
  sort: 'newest'
};

const directoryDb = window.pgSupabase;
const fallbackPhone = '+91 8758870366';
const fallbackWhatsApp = '918758870366';

document.addEventListener('DOMContentLoaded', async function () {
  wireDirectoryEvents();
  if (!directoryDb) return showMessage('The live database client is not configured yet.');
  await loadDirectorySettings();
  await loadDirectoryData();
});

function wireDirectoryEvents() {
  const form = document.querySelector('#search-form');
  if (form) form.addEventListener('submit', function (event) { event.preventDefault(); directoryState.page = 1; renderDirectory(); });
  const locationButton = document.querySelector('#use-location');
  if (locationButton) locationButton.addEventListener('click', useLocation);
  document.querySelectorAll('.filter-chip').forEach(function (button) {
    button.addEventListener('click', function () {
      document.querySelectorAll('.filter-chip').forEach(function (item) { item.classList.remove('active'); });
      button.classList.add('active');
      directoryState.radius = button.dataset.radius || '';
      directoryState.page = 1;
      renderDirectory();
    });
  });
  document.querySelectorAll('[data-directory-mode]').forEach(function (button) {
    button.addEventListener('click', function () {
      document.querySelectorAll('[data-directory-mode]').forEach(function (item) { item.classList.remove('active'); });
      button.classList.add('active');
      directoryState.mode = button.dataset.directoryMode || 'all';
      directoryState.page = 1;
      renderDirectory();
    });
  });
  document.querySelectorAll('[data-directory-category]').forEach(function (button) {
    button.addEventListener('click', function () {
      document.querySelectorAll('[data-directory-category]').forEach(function (item) { item.classList.remove('active'); });
      button.classList.add('active');
      directoryState.category = button.dataset.directoryCategory || 'all';
      directoryState.page = 1;
      renderDirectory();
    });
  });
  ['#food-filter', '#ac-filter', '#verification-filter', '#availability-filter', '#sort-filter'].forEach(function (selector) {
    const node = document.querySelector(selector);
    if (node) node.addEventListener('change', function () { directoryState.page = 1; renderDirectory(); });
  });
  document.querySelectorAll('.view-button').forEach(function (button) {
    button.addEventListener('click', function () {
      document.querySelectorAll('.view-button').forEach(function (item) { item.classList.remove('active'); });
      button.classList.add('active');
      const layout = document.querySelector('#results-layout');
      if (layout) layout.classList.toggle('map-mode', button.dataset.view === 'map');
      renderMap(filteredListings().slice((directoryState.page - 1) * directoryState.pageSize, directoryState.page * directoryState.pageSize));
    });
  });
  const grid = document.querySelector('#listing-grid');
  if (grid) grid.addEventListener('click', function (event) {
    const viewButton = event.target.closest('[data-view-listing]');
    const enquiryButton = event.target.closest('[data-enquire-listing]');
    if (viewButton) showListing(viewButton.dataset.viewListing);
    if (enquiryButton) openEnquiry(enquiryButton.dataset.enquireListing);
  });
  const pagination = document.querySelector('#pagination');
  if (pagination) pagination.addEventListener('click', function (event) {
    const pageButton = event.target.closest('[data-page]');
    if (!pageButton) return;
    directoryState.page = Number(pageButton.dataset.page || 1);
    renderDirectory();
    document.querySelector('#search')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const enquiryForm = document.querySelector('#enquiry-form');
  if (enquiryForm) enquiryForm.addEventListener('submit', submitEnquiry);
  document.querySelectorAll('[data-close-modal]').forEach(function (item) { item.addEventListener('click', closeListingModal); });
  document.querySelectorAll('[data-close-enquiry]').forEach(function (item) { item.addEventListener('click', closeEnquiryModal); });
  wireMobileNavigation();
}

function wireMobileNavigation() {
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.main-nav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', function () {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  nav.querySelectorAll('a').forEach(function (link) {
    link.addEventListener('click', function () {
      nav.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

async function loadDirectorySettings() {
  const result = await directoryDb.from('business_settings').select('key,value').eq('is_public', true);
  directoryState.settings = Object.fromEntries((result.data || []).map(function (row) { return [row.key, row.value]; }));
  const phone = directoryState.settings.business_phone || fallbackPhone;
  const whatsapp = directoryState.settings.whatsapp_number || fallbackWhatsApp;
  const instagram = directoryState.settings.instagram_url || 'https://www.instagram.com/ahmedabad_pg_connect/';
  const phoneNode = document.querySelector('#footer-phone');
  const whatsappNode = document.querySelector('#footer-whatsapp');
  const instagramNode = document.querySelector('#footer-instagram');
  if (phoneNode) phoneNode.href = 'tel:' + phone.replace(/\s/g, '');
  if (whatsappNode) whatsappNode.href = 'https://wa.me/' + whatsapp.replace(/\D/g, '');
  if (instagramNode) instagramNode.href = instagram;
}

async function loadDirectoryData() {
  const [listingResult, areaResult] = await Promise.all([
    directoryDb.from('pg_listings').select('*').eq('is_published', true).eq('is_active', true).eq('approval_status', 'approved').order('is_featured', { ascending: false }).order('created_at', { ascending: false }).range(0, 499),
    directoryDb.from('pg_areas').select('id,name,slug').eq('is_active', true).order('name')
  ]);
  if (listingResult.error) return showMessage('Listings could not be loaded right now. Please contact Ahmedabad PG Connect.');
  directoryState.listings = listingResult.data || [];
  directoryState.areas = areaResult.data || [];
  const ids = directoryState.listings.map(function (item) { return item.id; });
  if (ids.length) {
    const [imageResult, contactResult] = await Promise.all([
      directoryDb.from('pg_listing_images').select('listing_id,image_url,alt_text,sort_order,is_primary').in('listing_id', ids).eq('is_active', true).order('sort_order'),
      directoryDb.from('pg_listing_contacts').select('listing_id,contact_name,phone,whatsapp,visibility,consent_recorded').in('listing_id', ids).eq('is_active', true)
    ]);
    directoryState.images = imageResult.data || [];
    directoryState.contacts = contactResult.data || [];
  }
  const datalist = document.querySelector('#area-suggestions');
  if (datalist) datalist.innerHTML = directoryState.areas.map(function (area) { return '<option value="' + esc(area.name) + '"></option>'; }).join('');
  renderDirectory();
}

function filteredListings() {
  const form = document.querySelector('#search-form');
  const data = form ? new FormData(form) : new FormData();
  const search = String(data.get('search') || '').toLowerCase().trim();
  const gender = String(data.get('gender') || 'Any');
  const sharing = String(data.get('sharing') || 'Any');
  const minRent = Number(data.get('minRent') || 0);
  const maxRent = Number(data.get('maxRent') || 0);
  const foodOnly = Boolean(document.querySelector('#food-filter')?.checked);
  const acOnly = Boolean(document.querySelector('#ac-filter')?.checked);
  const verification = document.querySelector('#verification-filter')?.value || 'all';
  const availability = document.querySelector('#availability-filter')?.value || 'all';
  const sort = document.querySelector('#sort-filter')?.value || 'newest';
  return directoryState.listings.filter(function (item) {
    const type = listingType(item);
    const text = [item.name, item.area, item.address, item.description, item.amenities, item.room_type, item.nearby_landmarks].join(' ').toLowerCase();
    if (search && text.indexOf(search) < 0) return false;
    if (gender !== 'Any' && item.gender !== gender && item.gender !== 'Any' && type !== gender) return false;
    if (directoryState.category !== 'all' && type !== directoryState.category) return false;
    if (directoryState.mode === 'verified' && item.verification_status !== 'verified') return false;
    if (directoryState.mode === 'normal' && item.verification_status === 'verified') return false;
    if (verification !== 'all' && item.verification_status !== verification) return false;
    if (availability !== 'all' && item.availability_status !== availability) return false;
    if (sharing !== 'Any' && item.sharing !== sharing && item.sharing !== 'Any') return false;
    if (minRent && (!item.monthly_rent || Number(item.monthly_rent) < minRent)) return false;
    if (maxRent && (!item.monthly_rent || Number(item.monthly_rent) > maxRent)) return false;
    if (foodOnly && !item.food_available) return false;
    if (acOnly && !item.ac_available) return false;
    if (directoryState.lat !== null && directoryState.lng !== null && directoryState.radius) {
      const distance = distanceKm(directoryState.lat, directoryState.lng, Number(item.latitude), Number(item.longitude));
      if (!Number.isFinite(distance) || distance > Number(directoryState.radius)) return false;
    }
    return true;
  }).map(function (item) {
    return Object.assign({}, item, { distanceKm: directoryState.lat !== null && item.latitude !== null && item.longitude !== null ? distanceKm(directoryState.lat, directoryState.lng, Number(item.latitude), Number(item.longitude)) : null });
  }).sort(function (a, b) {
    if (sort === 'rent-low') return Number(a.monthly_rent || 0) - Number(b.monthly_rent || 0);
    if (sort === 'rent-high') return Number(b.monthly_rent || 0) - Number(a.monthly_rent || 0);
    if (sort === 'nearest') return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
    if (sort === 'verified') return Number(b.verification_status === 'verified') - Number(a.verification_status === 'verified');
    return Number(b.is_featured) - Number(a.is_featured) || new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });
}

function renderDirectory() {
  const items = filteredListings();
  const totalPages = Math.max(1, Math.ceil(items.length / directoryState.pageSize));
  directoryState.page = Math.min(directoryState.page, totalPages);
  const start = (directoryState.page - 1) * directoryState.pageSize;
  const pageItems = items.slice(start, start + directoryState.pageSize);
  const title = document.querySelector('#results-title');
  if (title) title.textContent = items.length + ' option' + (items.length === 1 ? '' : 's') + ' available';
  const grid = document.querySelector('#listing-grid');
  if (grid) grid.innerHTML = pageItems.length ? pageItems.map(renderCard).join('') : '<div class="notice directory-empty"><strong>No PGs match these filters yet.</strong><span>Availability is shown only after the listing is confirmed. Contact us at 8758870366 for manual assistance.</span></div>';
  renderPagination(totalPages, items.length);
  renderMap(pageItems);
}

function renderCard(item) {
  const image = primaryImage(item.id);
  const verified = item.verification_status === 'verified';
  const type = listingType(item);
  const maps = mapsUrl(item);
  const rent = item.monthly_rent ? '₹' + formatMoney(item.monthly_rent) : 'Contact for details';
  const availability = item.availability_status === 'available' ? 'Available now' : item.availability_status === 'unavailable' ? 'Currently unavailable' : 'Availability to confirm';
  const beds = item.available_beds ? item.available_beds + ' beds listed' : 'Beds to confirm';
  return '<article class="listing-card directory-card"><div class="listing-visual directory-visual">' + (image ? '<img src="' + esc(image.image_url) + '" alt="' + esc(image.alt_text || item.name) + '" loading="lazy">' : '<span class="placeholder-label">Property photo pending verification</span>') + (item.is_featured ? '<span class="featured-tag">Featured</span>' : '') + '<span class="verification-tag ' + (verified ? 'is-verified' : 'is-normal') + '">' + (verified ? '✓ Verified PG' : 'Normal PG') + '</span></div><div class="listing-body"><div class="listing-top"><div><h3>' + esc(item.name) + '</h3><div class="listing-area">⌖ ' + esc(item.area || 'Ahmedabad') + (item.distanceKm !== null ? ' · ' + item.distanceKm.toFixed(1) + ' km away' : '') + '</div></div><div class="rent">' + rent + (item.monthly_rent ? '<small>/ month</small>' : '') + '</div></div><div class="listing-meta"><span class="meta-chip">' + esc(type) + '</span><span class="meta-chip">' + esc(item.sharing || 'Sharing details on enquiry') + '</span><span class="meta-chip">' + (item.ac_available ? 'AC' : 'Non-AC') + '</span><span class="meta-chip">' + (item.food_available ? 'Food' : 'Food details') + '</span></div><p class="listing-status">' + esc(availability) + ' · ' + beds + '</p><div class="listing-footer"><button class="small-button" data-view-listing="' + item.id + '">View details</button><a class="small-button map-link" href="' + esc(maps) + '" target="_blank" rel="noreferrer">Google Maps</a><button class="small-button primary" data-enquire-listing="' + item.id + '">Enquire</button></div></div></article>';
}

function renderPagination(totalPages, count) {
  const node = document.querySelector('#pagination');
  if (!node) return;
  if (count <= directoryState.pageSize) { node.innerHTML = ''; return; }
  let html = '<button type="button" class="page-button" data-page="' + Math.max(1, directoryState.page - 1) + '"' + (directoryState.page === 1 ? ' disabled' : '') + '>Previous</button>';
  for (let page = 1; page <= totalPages; page += 1) html += '<button type="button" class="page-button ' + (page === directoryState.page ? 'active' : '') + '" data-page="' + page + '">' + page + '</button>';
  html += '<button type="button" class="page-button" data-page="' + Math.min(totalPages, directoryState.page + 1) + '"' + (directoryState.page === totalPages ? ' disabled' : '') + '>Next</button>';
  node.innerHTML = html;
}

function renderMap(items) {
  const map = document.querySelector('#map');
  if (!map) return;
  if (!items.length) {
    map.innerHTML = '<div class="map-placeholder"><span>⌖</span><strong>Google Maps locations</strong><p>Verified and confirmed listings will appear here with exact Google Maps links.</p></div>';
    return;
  }
  map.innerHTML = '<div class="map-placeholder map-results"><span>⌖</span><strong>Google Maps locations</strong><p>Open any exact listing location in Google Maps. Coordinates come only from approved database records.</p><div class="map-location-list">' + items.map(function (item) { return '<a href="' + esc(mapsUrl(item)) + '" target="_blank" rel="noreferrer"><b>' + esc(item.name) + '</b><small>' + esc(item.area || 'Ahmedabad') + ' · Open directions ↗</small></a>'; }).join('') + '</div></div>';
}

function showListing(id) {
  const item = directoryState.listings.find(function (listing) { return String(listing.id) === String(id); });
  if (!item) return;
  const phone = (directoryState.settings.business_phone || fallbackPhone).replace(/\s/g, '');
  const whatsapp = (directoryState.settings.whatsapp_number || fallbackWhatsApp).replace(/\D/g, '');
  const message = encodeURIComponent('Hello Ahmedabad PG Connect, I am interested in ' + item.name + ' (' + (item.area || 'Ahmedabad') + '), listing ID ' + item.id + '. Please share current availability.');
  const imageMarkup = listingImages(item.id).map(function (image) { return '<img src="' + esc(image.image_url) + '" alt="' + esc(image.alt_text || item.name) + '" loading="lazy">'; }).join('');
  const contact = publicContact(item.id);
  const sourceLabel = item.verification_status === 'verified' ? 'Last verified' : 'Source checked';
  const contactMarkup = contact ? '<p class="owner-contact"><strong>Public PG contact:</strong> ' + esc(contact.contact_name || 'PG manager') + (contact.phone ? ' · <a href="tel:' + esc(contact.phone) + '">' + esc(contact.phone) + '</a>' : '') + '</p>' : '<p class="muted">Owner contact is private. Contact Ahmedabad PG Connect first for assistance.</p>';
  const content = document.querySelector('#modal-content');
  if (!content) return;
  content.innerHTML = '<div class="detail-top"><div><span class="eyebrow">' + (item.verification_status === 'verified' ? 'Verified PG' : 'Normal PG listing') + ' · ' + esc(listingType(item)) + '</span><h2 id="modal-title">' + esc(item.name) + '</h2><p class="listing-area">⌖ ' + esc(item.address || item.area || 'Ahmedabad') + '</p></div><div class="rent">' + (item.monthly_rent ? '₹' + formatMoney(item.monthly_rent) + '<small>/ month</small>' : 'Contact for details') + '</div></div>' + (imageMarkup ? '<div class="detail-gallery">' + imageMarkup + '</div>' : '<div class="listing-visual directory-visual detail-placeholder"><span class="placeholder-label">Property photo pending verification</span></div>') + '<p class="detail-description">' + esc(item.description || 'Ask us for current room details and visit timing.') + '</p><div class="detail-boxes"><div class="detail-box"><small>Availability</small><strong>' + esc(item.availability_status === 'available' ? 'Confirmed' : 'Contact first') + '</strong></div><div class="detail-box"><small>Available beds</small><strong>' + (item.available_beds ? item.available_beds : 'Contact first') + '</strong></div><div class="detail-box"><small>' + sourceLabel + '</small><strong>' + dateText(item.last_verified_at || item.updated_at) + '</strong></div></div><p class="muted"><strong>Facilities:</strong> ' + esc(item.amenities || 'Details available on enquiry') + '</p>' + contactMarkup + '<div class="detail-actions"><button class="btn btn-primary" data-modal-enquire="' + item.id + '">Submit enquiry</button><a class="btn btn-ghost" target="_blank" rel="noreferrer" href="https://wa.me/' + whatsapp + '?text=' + message + '">WhatsApp Ahmedabad PG Connect</a><a class="btn btn-ghost" href="tel:' + phone + '">Call Ahmedabad PG Connect</a><a class="btn btn-ghost" target="_blank" rel="noreferrer" href="' + esc(mapsUrl(item)) + '">Open Google Maps</a></div>';
  const listingModal = document.querySelector('#listing-modal');
  if (listingModal) listingModal.classList.remove('hidden');
  const enquireButton = content.querySelector('[data-modal-enquire]');
  if (enquireButton) enquireButton.addEventListener('click', function () { closeListingModal(); openEnquiry(id); });
}

function openEnquiry(id) {
  const hidden = document.querySelector('#enquiry-form [name="listingId"]');
  if (hidden) hidden.value = id || '';
  document.querySelector('#enquiry-modal')?.classList.remove('hidden');
}
function closeListingModal() { document.querySelector('#listing-modal')?.classList.add('hidden'); }
function closeEnquiryModal() { document.querySelector('#enquiry-modal')?.classList.add('hidden'); }

async function submitEnquiry(event) {
  event.preventDefault();
  if (!directoryDb) return;
  const form = new FormData(event.target);
  const resultNode = document.querySelector('#enquiry-result');
  const code = 'PG-' + new Date().getFullYear() + '-' + String(Date.now()).slice(-7);
  const payload = {
    public_code: code,
    student_name: form.get('studentName'),
    mobile: form.get('mobile'),
    whatsapp: form.get('whatsapp') || '',
    email: form.get('email') || '',
    preferred_area: form.get('preferredArea') || '',
    gender: form.get('gender') || 'Any',
    occupation: form.get('occupation') || 'Student',
    budget: form.get('budget') ? Number(form.get('budget')) : null,
    sharing: form.get('sharing') || 'Any',
    food_required: form.get('foodRequired') === 'on',
    ac_required: form.get('acRequired') === 'on',
    move_in_date: form.get('moveInDate') || null,
    listing_id: form.get('listingId') ? Number(form.get('listingId')) : null,
    additional_requirements: form.get('additionalRequirements') || '',
    source: 'website_directory',
    consent: form.get('consent') === 'on'
  };
  const response = await directoryDb.from('enquiries').insert(payload).select('public_code').single();
  if (resultNode) {
    resultNode.className = 'full form-result ' + (response.error ? 'error' : '');
    resultNode.textContent = response.error ? 'Unable to submit enquiry. Please call 8758870366 directly.' : 'Enquiry submitted. Your ID is ' + response.data.public_code + '.';
  }
  if (!response.error) event.target.reset();
}

function useLocation() {
  if (!navigator.geolocation) return showMessage('Location is not supported by this browser. Search by Ahmedabad area instead.');
  navigator.geolocation.getCurrentPosition(function (position) {
    directoryState.lat = position.coords.latitude;
    directoryState.lng = position.coords.longitude;
    showMessage('Showing listings nearest to your current location.');
    renderDirectory();
  }, function () { showMessage('Location permission was not granted. You can continue with manual area search.'); });
}

function primaryImage(id) { return listingImages(id).find(function (image) { return image.is_primary; }) || listingImages(id)[0] || null; }
function listingImages(id) { return directoryState.images.filter(function (image) { return String(image.listing_id) === String(id); }); }
function publicContact(id) { return directoryState.contacts.find(function (contact) { return String(contact.listing_id) === String(id) && contact.consent_recorded && (contact.visibility === 'public_source' || contact.visibility === 'consented'); }) || null; }
function listingType(item) { return item.listing_type && item.listing_type !== 'Unknown' ? item.listing_type : (item.gender === 'Boys' || item.gender === 'Girls' ? item.gender : 'Co-living'); }
function mapsUrl(item) { if (item.google_maps_url) return item.google_maps_url; if (item.latitude !== null && item.longitude !== null) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(item.latitude + ',' + item.longitude); return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((item.name || '') + ' ' + (item.address || item.area || 'Ahmedabad')); }
function showMessage(message) { const node = document.querySelector('#search-message'); if (node) { node.textContent = message; node.classList.remove('hidden'); } }
function distanceKm(lat1, lon1, lat2, lon2) { if (!Number.isFinite(lat2) || !Number.isFinite(lon2)) return Infinity; const rad = Math.PI / 180; const dLat = (lat2 - lat1) * rad; const dLon = (lon2 - lon1) * rad; const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2; return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); }
function formatMoney(value) { return new Intl.NumberFormat('en-IN').format(Number(value || 0)); }
function dateText(value) { return value ? new Date(value).toLocaleDateString('en-IN') : 'Not verified'; }
function esc(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (character) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]; }); }
