document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-auth-tab]').forEach(tab => tab.addEventListener('click', () => switchAuth(tab.dataset.authTab)));
  document.querySelector('#owner-login-form').addEventListener('submit', ownerLogin);
  document.querySelector('#owner-register-form').addEventListener('submit', ownerRegister);
  document.querySelector('#owner-logout').addEventListener('click', logout);
  document.querySelector('#show-listing-form').addEventListener('click', () => document.querySelector('#listing-form-panel').classList.remove('hidden'));
  document.querySelector('#hide-listing-form').addEventListener('click', () => document.querySelector('#listing-form-panel').classList.add('hidden'));
  document.querySelector('#owner-listing-form').addEventListener('submit', addListing);
  await loadOwner();
});

function switchAuth(tab) { document.querySelectorAll('[data-auth-tab]').forEach(item => item.classList.toggle('active', item.dataset.authTab === tab)); document.querySelector('#owner-login-form').classList.toggle('hidden', tab !== 'login'); document.querySelector('#owner-register-form').classList.toggle('hidden', tab !== 'register'); }

async function ownerLogin(event) {
  event.preventDefault(); const payload = Object.fromEntries(new FormData(event.target).entries());
  const response = await fetch('/api/auth/owner/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); const data = await response.json();
  showResult('#owner-login-result', response.ok ? `Welcome back, ${data.ownerName}.` : 'Invalid email or password.', !response.ok); if (response.ok) await loadOwner();
}

async function ownerRegister(event) {
  event.preventDefault(); const payload = Object.fromEntries(new FormData(event.target).entries());
  const response = await fetch('/api/auth/owner/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); const data = await response.json();
  showResult('#owner-register-result', response.ok ? `${data.message} You can log in after registration.` : (data.error || 'Unable to register.'), !response.ok); if (response.ok) { event.target.reset(); switchAuth('login'); }
}

async function loadOwner() {
  const response = await fetch('/api/owner/me'); if (!response.ok) { document.querySelector('#owner-auth').classList.remove('hidden'); document.querySelector('#owner-dashboard').classList.add('hidden'); return; }
  const owner = await response.json(); document.querySelector('#owner-auth').classList.add('hidden'); document.querySelector('#owner-dashboard').classList.remove('hidden'); document.querySelector('#owner-welcome').textContent = `${owner.Name || owner.name}'s dashboard`; document.querySelector('#owner-status').textContent = `Account status: ${owner.ApprovalStatus || owner.approvalStatus}. Listings are reviewed before public publication.`; await refreshOwnerData();
}

async function refreshOwnerData() {
  const [listingResponse, enquiryResponse] = await Promise.all([fetch('/api/owner/listings'), fetch('/api/owner/enquiries')]); const listings = await listingResponse.json(); const enquiries = await enquiryResponse.json();
  document.querySelector('#owner-stats').innerHTML = [['Total listings', listings.length], ['Published', listings.filter(x => x.isPublished).length], ['Available beds', listings.reduce((sum, x) => sum + x.availableBeds, 0)], ['Shared enquiries', enquiries.length]].map(([label, value]) => `<div class="stat-card"><small>${label}</small><strong>${value}</strong></div>`).join('');
  document.querySelector('#owner-listings').innerHTML = listings.length ? listings.map(item => `<div class="compact-item"><strong>${escapeText(item.name)}</strong><small>${escapeText(item.area)} · ₹${Number(item.monthlyRent).toLocaleString('en-IN')} · ${item.availableBeds} beds</small><div class="item-actions"><span class="status-tag ${item.approvalStatus.toLowerCase()}">${item.approvalStatus}</span></div></div>`).join('') : '<div class="muted">No listings submitted yet.</div>';
  document.querySelector('#owner-enquiries').innerHTML = enquiries.length ? enquiries.map(item => `<div class="compact-item"><strong>${item.publicCode} · ${escapeText(item.studentName)}</strong><small>${escapeText(item.preferredArea || 'Area not specified')} · ${escapeText(item.sharing || 'Any sharing')}</small><div class="item-actions"><span class="status-tag">${item.status}</span></div></div>`).join('') : '<div class="muted">No enquiries have been shared with you yet.</div>';
}

async function addListing(event) {
  event.preventDefault(); const form = new FormData(event.target); const payload = Object.fromEntries(form.entries());
  ['monthlyRent','securityDeposit','availableBeds','latitude','longitude'].forEach(field => payload[field] = payload[field] ? Number(payload[field]) : 0); payload.foodAvailable = payload.foodAvailable === 'true'; payload.acAvailable = payload.acAvailable === 'true';
  const response = await fetch('/api/owner/listings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); const data = await response.json();
  showResult('#listing-result', response.ok ? 'Listing submitted for admin review.' : (data.error || 'Unable to submit listing.'), !response.ok); if (response.ok) { event.target.reset(); document.querySelector('#listing-form-panel').classList.add('hidden'); await refreshOwnerData(); }
}

async function logout() { await fetch('/api/auth/logout', { method: 'POST' }); location.reload(); }
function showResult(selector, message, error) { const node = document.querySelector(selector); node.textContent = message; node.classList.toggle('error', error); }
function escapeText(value) { return String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[character])); }
