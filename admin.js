const db = window.pgSupabase;
const adminState = { session: null, profile: null, settings: null };

const statusOptions = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['qualified', 'Qualified'],
  ['pg_suggested', 'PG suggested'],
  ['visit_scheduled', 'Visit scheduled'],
  ['visited', 'Visited'],
  ['admission_confirmed', 'Admission confirmed'],
  ['commission_pending', 'Commission pending'],
  ['commission_paid', 'Commission paid'],
  ['follow_up_pending', 'Follow-up pending'],
  ['rejected', 'Rejected'],
  ['lost', 'Lost']
];

document.addEventListener('DOMContentLoaded', async function () {
  if (!db) return setResult('admin-login-result', 'Database client is not configured.', true);
  wireAdminEvents();
  const sessionResult = await db.auth.getSession();
  if (sessionResult.data.session) {
    adminState.session = sessionResult.data.session;
    await loadAdmin();
  }
});

function wireAdminEvents() {
  document.querySelector('#admin-login-form').addEventListener('submit', loginAdmin);
  document.querySelector('#admin-logout').addEventListener('click', async function () { await db.auth.signOut(); location.reload(); });
  document.querySelector('#refresh-admin').addEventListener('click', refreshAdmin);
  document.querySelector('#admin-status-filter').addEventListener('change', refreshEnquiriesOnly);
  document.querySelector('#settings-form').addEventListener('submit', saveSettings);
}

async function loginAdmin(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const result = await db.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') });
  if (result.error) return setResult('admin-login-result', result.error.message, true);
  adminState.session = result.data.session;
  await loadAdmin();
}

async function loadAdmin() {
  const userResult = await db.auth.getUser();
  if (userResult.error) return setResult('admin-login-result', userResult.error.message, true);
  const profileResult = await db.from('profiles').select('*').eq('id', userResult.data.user.id).single();
  if (profileResult.error || !profileResult.data || profileResult.data.role !== 'admin') {
    await db.auth.signOut();
    return setResult('admin-login-result', 'This account is not authorized as Super Admin.', true);
  }
  adminState.profile = profileResult.data;
  document.querySelector('#admin-login').classList.add('hidden');
  document.querySelector('#admin-dashboard').classList.remove('hidden');
  await refreshAdmin();
}

async function refreshAdmin() {
  setNotice('Loading live business data...', false);
  const [ownersResult, listingsResult, enquiriesResult, settingsResult] = await Promise.all([
    db.from('profiles').select('*').eq('role', 'owner').order('created_at', { ascending: false }),
    db.from('pg_listings').select('*').order('created_at', { ascending: false }),
    db.from('enquiries').select('*').order('created_at', { ascending: false }),
    db.from('business_settings').select('*').limit(1).maybeSingle()
  ]);
  if (ownersResult.error || listingsResult.error || enquiriesResult.error) {
    return setNotice([ownersResult.error, listingsResult.error, enquiriesResult.error].filter(Boolean).map(function (x) { return x.message; }).join(' | '), true);
  }
  adminState.settings = settingsResult.data || null;
  const owners = ownersResult.data || [];
  const listings = listingsResult.data || [];
  const enquiries = enquiriesResult.data || [];
  renderStats(owners, listings, enquiries);
  renderOwners(owners);
  renderListings(listings);
  renderEnquiries(enquiries);
  fillSettings(adminState.settings);
  setNotice('Dashboard refreshed from Supabase.', false);
}

async function refreshEnquiriesOnly() {
  const result = await db.from('enquiries').select('*').order('created_at', { ascending: false });
  if (result.error) return setNotice(result.error.message, true);
  renderEnquiries(result.data || []);
}

function renderStats(owners, listings, enquiries) {
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = enquiries.filter(function (item) { return String(item.created_at || '').slice(0, 10) === today; }).length;
  const pendingOwners = owners.filter(function (item) { return item.approval_status !== 'approved'; }).length;
  const activeListings = listings.filter(function (item) { return item.is_active && item.is_published && item.approval_status === 'approved'; }).length;
  const pendingListings = listings.filter(function (item) { return item.approval_status === 'pending'; }).length;
  const admissions = enquiries.filter(function (item) { return item.status === 'admission_confirmed'; }).length;
  document.querySelector('#admin-stats').innerHTML = [
    stat('PG owners', owners.length),
    stat('Pending owners', pendingOwners),
    stat('Active listings', activeListings),
    stat('Pending listings', pendingListings),
    stat('All enquiries', enquiries.length),
    stat("Today's enquiries", todayCount),
    stat('Admissions', admissions)
  ].join('');
}

function renderOwners(owners) {
  const body = document.querySelector('#admin-owners');
  body.innerHTML = owners.length ? owners.map(function (item) {
    const action = item.approval_status === 'approved' ? '<button class="btn btn-small btn-ghost" data-owner-action="suspended" data-id="' + item.id + '">Suspend</button>' : '<button class="btn btn-small btn-primary" data-owner-action="approved" data-id="' + item.id + '">Approve</button>';
    return '<tr><td><strong>' + esc(item.full_name || 'Unnamed owner') + '</strong><small>' + esc(item.business_name || 'No business name') + '</small></td><td>' + esc(item.business_name || '—') + '</td><td>' + esc(item.mobile || '—') + '<br><small>' + esc(item.email || 'Auth email') + '</small></td><td><span class="status-badge">' + esc(item.approval_status || 'pending') + '</span></td><td>' + dateText(item.created_at) + '</td><td>' + action + '</td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty-state">No PG owner registrations yet.</td></tr>';
  body.querySelectorAll('[data-owner-action]').forEach(function (button) { button.addEventListener('click', function () { updateOwner(button.dataset.id, button.dataset.ownerAction); }); });
}

function renderListings(listings) {
  const node = document.querySelector('#admin-listings');
  const listingTypes = [['', 'Unknown'], ['Boys', 'Boys PG'], ['Girls', 'Girls PG'], ['Co-living', 'Co-living PG']];
  const verificationStates = [['unverified', 'Normal / unverified'], ['in_review', 'In review'], ['verified', 'Verified PG'], ['stale', 'Needs refresh']];
  const availabilityStates = [['needs_confirmation', 'Needs confirmation'], ['available', 'Available'], ['unavailable', 'Unavailable'], ['unknown', 'Unknown']];
  function options(list, current) { return list.map(function (option) { return '<option value="' + esc(option[0]) + '"' + (String(current || '') === option[0] ? ' selected' : '') + '>' + option[1] + '</option>'; }).join(''); }
  node.innerHTML = listings.length ? listings.map(function (item) {
    const approved = item.approval_status === 'approved' && item.is_published;
    const action = approved ? '<button class="btn btn-small btn-ghost" data-listing-action="rejected" data-id="' + item.id + '">Unpublish</button>' : '<button class="btn btn-small btn-primary" data-listing-action="approved" data-id="' + item.id + '">Approve</button>';
    return '<div class="compact-row"><div><strong>' + esc(item.name) + '</strong><small>' + esc(item.area) + ' · ₹' + money(item.monthly_rent) + ' · ' + Number(item.available_beds || 0) + ' beds</small><small>Approval: ' + esc(item.approval_status || 'pending') + (item.is_published ? ' · Published' : ' · Hidden') + ' · Last checked: ' + dateText(item.last_verified_at) + '</small><div class="listing-meta-controls"><label>Category<select class="admin-listing-meta" data-field="listing_type" data-id="' + item.id + '">' + options(listingTypes, item.listing_type) + '</select></label><label>Verification<select class="admin-listing-meta" data-field="verification_status" data-id="' + item.id + '">' + options(verificationStates, item.verification_status || 'unverified') + '</select></label><label>Availability<select class="admin-listing-meta" data-field="availability_status" data-id="' + item.id + '">' + options(availabilityStates, item.availability_status || 'unknown') + '</select></label></div></div><div class="row-actions">' + action + '</div></div>';
  }).join('') : '<div class="empty-state">No PG listings submitted yet.</div>';
  node.querySelectorAll('[data-listing-action]').forEach(function (button) { button.addEventListener('click', function () { updateListing(button.dataset.id, button.dataset.listingAction); }); });
  node.querySelectorAll('.admin-listing-meta').forEach(function (select) { select.addEventListener('change', function () { updateListingMeta(select.dataset.id, select.dataset.field, select.value); }); });
}

function renderEnquiries(enquiries) {
  const filter = document.querySelector('#admin-status-filter').value;
  const filtered = filter ? enquiries.filter(function (item) { return item.status === filter; }) : enquiries;
  const body = document.querySelector('#admin-enquiries');
  body.innerHTML = filtered.length ? filtered.map(function (item) {
    const options = statusOptions.map(function (option) { return '<option value="' + option[0] + '"' + (item.status === option[0] ? ' selected' : '') + '>' + option[1] + '</option>'; }).join('');
    return '<tr><td><strong>' + esc(item.public_code || item.id) + '</strong><small>' + dateText(item.created_at) + '</small></td><td><strong>' + esc(item.student_name) + '</strong><small>' + esc(item.mobile) + '</small></td><td>' + esc(item.preferred_area || 'Any area') + '<br><small>₹' + money(item.monthly_budget) + ' · ' + esc(item.sharing_preference || 'Any sharing') + '</small></td><td><select class="admin-status" data-id="' + item.id + '">' + options + '</select></td><td>' + dateText(item.created_at) + '</td><td><button class="btn btn-small btn-ghost" data-copy-mobile="' + esc(item.mobile || '') + '">Copy mobile</button></td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty-state">No enquiries match this filter.</td></tr>';
  body.querySelectorAll('.admin-status').forEach(function (select) { select.addEventListener('change', function () { updateEnquiry(select.dataset.id, select.value); }); });
  body.querySelectorAll('[data-copy-mobile]').forEach(function (button) { button.addEventListener('click', async function () { await navigator.clipboard.writeText(button.dataset.copyMobile || ''); setNotice('Mobile number copied.', false); }); });
}

async function updateOwner(id, status) {
  const result = await db.from('profiles').update({ approval_status: status }).eq('id', id);
  if (result.error) return setNotice(result.error.message, true);
  await refreshAdmin();
}

async function updateListing(id, status) {
  const approved = status === 'approved';
  const result = await db.from('pg_listings').update({ approval_status: status, is_published: approved, is_active: approved }).eq('id', id);
  if (result.error) return setNotice(result.error.message, true);
  await refreshAdmin();
}

async function updateListingMeta(id, field, value) {
  const patch = {};
  patch[field] = value || null;
  if (field === 'verification_status' && value === 'verified') patch.last_verified_at = new Date().toISOString();
  const result = await db.from('pg_listings').update(patch).eq('id', id);
  if (result.error) return setNotice(result.error.message, true);
  setNotice('Listing ' + field.replace('_', ' ') + ' updated.', false);
  await refreshAdmin();
}

async function updateEnquiry(id, status) {
  const result = await db.from('enquiries').update({ status: status, updated_at: new Date().toISOString() }).eq('id', id);
  if (result.error) return setNotice(result.error.message, true);
  setNotice('Enquiry status updated.', false);
}

function fillSettings(settings) {
  if (!settings) return;
  const form = document.querySelector('#settings-form');
  ['business_phone', 'whatsapp_number', 'business_email', 'instagram_url'].forEach(function (field) { if (form.elements[field]) form.elements[field].value = settings[field] || ''; });
}

async function saveSettings(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const patch = { business_phone: form.get('business_phone') || '', whatsapp_number: form.get('whatsapp_number') || '', business_email: form.get('business_email') || '', instagram_url: form.get('instagram_url') || '', updated_at: new Date().toISOString() };
  let result;
  if (adminState.settings && adminState.settings.id) result = await db.from('business_settings').update(patch).eq('id', adminState.settings.id);
  else result = await db.from('business_settings').insert(patch);
  setResult('settings-result', result.error ? result.error.message : 'Business settings saved.', !!result.error);
  if (!result.error) await refreshAdmin();
}

function stat(label, value) { return '<div class="stat-card"><small>' + label + '</small><strong>' + value + '</strong></div>'; }
function money(value) { return new Intl.NumberFormat('en-IN').format(Number(value || 0)); }
function dateText(value) { return value ? new Date(value).toLocaleDateString('en-IN') : '—'; }
function setResult(id, message, error) { const node = document.getElementById(id); if (node) { node.textContent = message; node.classList.toggle('error', !!error); } }
function setNotice(message, error) { const node = document.querySelector('#admin-notice'); if (node) { node.textContent = message; node.classList.remove('hidden'); node.classList.toggle('error', !!error); } }
function esc(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (character) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]; }); }



/* Premium admin shell interactions — no business logic changes */
document.addEventListener('DOMContentLoaded', function () {
  const body = document.body;
  const menuToggle = document.querySelector('#admin-menu-toggle');
  const sidebarCollapse = document.querySelector('#admin-sidebar-collapse');
  const sidebarLinks = document.querySelectorAll('.admin-nav a');
  if (menuToggle) {
    menuToggle.addEventListener('click', function () {
      const open = body.classList.toggle('admin-sidebar-open');
      menuToggle.setAttribute('aria-expanded', String(open));
    });
  }
  if (sidebarCollapse) {
    sidebarCollapse.addEventListener('click', function () {
      body.classList.toggle('admin-sidebar-collapsed');
    });
  }
  sidebarLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      sidebarLinks.forEach(function (item) { item.classList.remove('active'); });
      link.classList.add('active');
      body.classList.remove('admin-sidebar-open');
      if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
    });
  });
});
