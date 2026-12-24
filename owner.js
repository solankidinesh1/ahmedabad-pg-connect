const db = window.pgSupabase;
const ownerState = { session: null, profile: null };

document.addEventListener('DOMContentLoaded', async function () {
  if (!db) return setResult('owner-login-result', 'Database client is not configured.', true);
  wireOwnerEvents();
  const sessionResult = await db.auth.getSession();
  if (sessionResult.data.session) { ownerState.session = sessionResult.data.session; await loadOwner(); }
});

function wireOwnerEvents() {
  document.querySelectorAll('[data-auth-tab]').forEach(function (button) { button.addEventListener('click', function () { document.querySelectorAll('[data-auth-tab]').forEach(function (item) { item.classList.toggle('active', item === button); }); document.querySelector('#owner-login-form').classList.toggle('hidden', button.dataset.authTab !== 'login'); document.querySelector('#owner-register-form').classList.toggle('hidden', button.dataset.authTab !== 'register'); }); });
  document.querySelector('#owner-login-form').addEventListener('submit', loginOwner);
  document.querySelector('#owner-register-form').addEventListener('submit', registerOwner);
  document.querySelector('#owner-logout').addEventListener('click', function () { db.auth.signOut().then(function () { location.reload(); }); });
  document.querySelector('#show-listing-form').addEventListener('click', function () { document.querySelector('#listing-form-panel').classList.remove('hidden'); });
  document.querySelector('#hide-listing-form').addEventListener('click', function () { document.querySelector('#listing-form-panel').classList.add('hidden'); });
  document.querySelector('#owner-listing-form').addEventListener('submit', submitListing);
}

async function registerOwner(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const result = await db.auth.signUp({ email: form.get('email'), password: form.get('password'), options: { data: { full_name: form.get('name'), mobile: form.get('mobile'), business_name: form.get('businessName') || '', role: 'owner' } } });
  if (result.error) return setResult('owner-register-result', result.error.message, true);
  setResult('owner-register-result', result.data.session ? 'Registration complete. You can open your dashboard.' : 'Registration created. Check your email if confirmation is requested, then log in.', false);
  if (result.data.session) { ownerState.session = result.data.session; await loadOwner(); }
}

async function loginOwner(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const result = await db.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') });
  if (result.error) return setResult('owner-login-result', result.error.message, true);
  ownerState.session = result.data.session;
  await loadOwner();
}

async function loadOwner() {
  const userResult = await db.auth.getUser();
  if (userResult.error) return;
  const profileResult = await db.from('profiles').select('*').eq('id', userResult.data.user.id).single();
  if (profileResult.error || !profileResult.data || profileResult.data.role !== 'owner') return setResult('owner-login-result', 'This account is not an owner account.', true);
  ownerState.profile = profileResult.data;
  document.querySelector('#owner-auth').classList.add('hidden');
  document.querySelector('#owner-dashboard').classList.remove('hidden');
  document.querySelector('#owner-welcome').textContent = 'Welcome, ' + (ownerState.profile.full_name || 'PG owner');
  document.querySelector('#owner-status').textContent = ownerState.profile.approval_status === 'approved' ? 'Your owner account is approved.' : 'Your account is pending admin review. You can submit listings; they become public only after approval.';
  await refreshOwnerData();
}

async function refreshOwnerData() {
  const ownerId = ownerState.profile.id;
  const listingsResult = await db.from('pg_listings').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false });
  const leadsResult = await db.from('enquiries').select('*').order('created_at', { ascending: false });
  const listings = listingsResult.data || [];
  const leads = leadsResult.data || [];
  document.querySelector('#owner-stats').innerHTML = stat('Listings', listings.length) + stat('Active', listings.filter(function (x) { return x.is_active; }).length) + stat('Beds', listings.reduce(function (total, x) { return total + Number(x.available_beds || 0); }, 0)) + stat('Enquiries', leads.length);
  document.querySelector('#owner-listings').innerHTML = listings.length ? listings.map(function (item) { return '<div class="compact-row"><div><strong>' + esc(item.name) + '</strong><small>' + esc(item.area) + ' · ' + esc(item.listing_type || item.gender || 'Category pending') + ' · ₹' + money(item.monthly_rent) + ' · ' + item.available_beds + ' beds</small><small>' + esc(item.approval_status || 'pending') + ' · ' + esc(item.verification_status || 'unverified') + ' · ' + esc(item.availability_status || 'needs_confirmation') + '</small></div><span class="status-badge">' + esc(item.approval_status || 'pending') + '</span></div>'; }).join('') : '<div class="empty-state">No listings yet. Add your first PG for review.</div>';
  document.querySelector('#owner-enquiries').innerHTML = leads.length ? leads.map(function (item) { return '<div class="compact-row"><div><strong>' + esc(item.public_code) + ' · ' + esc(item.student_name) + '</strong><small>' + esc(item.preferred_area || 'Area not specified') + ' · ' + esc(item.status) + '</small></div><span class="status-badge">' + esc(item.mobile) + '</span></div>'; }).join('') : '<div class="empty-state">No assigned enquiries yet.</div>';
}

async function submitListing(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const payload = { owner_id: ownerState.profile.id, name: form.get('name'), area: form.get('area'), address: form.get('address'), gender: form.get('gender'), listing_type: form.get('listingType') || null, sharing: form.get('sharing'), room_type: form.get('roomType') || null, monthly_rent: Number(form.get('monthlyRent')), security_deposit: Number(form.get('securityDeposit') || 0), available_beds: Number(form.get('availableBeds')), availability_status: form.get('availabilityStatus') || 'needs_confirmation', food_available: form.get('foodAvailable') === 'true', ac_available: form.get('acAvailable') === 'true', latitude: form.get('latitude') ? Number(form.get('latitude')) : null, longitude: form.get('longitude') ? Number(form.get('longitude')) : null, google_maps_url: form.get('googleMapsUrl') || null, nearby_landmarks: form.get('nearbyLandmarks') || null, description: form.get('description') || '', amenities: form.get('amenities') || '', source_type: 'owner_portal', verification_status: 'unverified', approval_status: 'pending', is_published: false, is_active: true };
  const result = await db.from('pg_listings').insert(payload).select('id').single();
  setResult('listing-result', result.error ? result.error.message : 'Listing submitted for admin review. It will remain hidden until approval and availability confirmation.', !!result.error);
  if (!result.error) { event.target.reset(); await refreshOwnerData(); }
}

function stat(label, value) { return '<div class="stat-card"><small>' + label + '</small><strong>' + value + '</strong></div>'; }
function money(value) { return new Intl.NumberFormat('en-IN').format(Number(value || 0)); }
function setResult(id, message, error) { const node = document.getElementById(id); if (node) { node.textContent = message; node.classList.toggle('error', !!error); } }
function esc(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (character) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]; }); }
