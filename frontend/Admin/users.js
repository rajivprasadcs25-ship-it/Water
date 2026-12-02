const tableBody = document.querySelector('#users-table');
const tableWrap = document.querySelector('#users-table-wrap');
const message = document.querySelector('#users-message');
const search = document.querySelector('#user-search');
const accountCount = document.querySelector('#account-count');
const accountType = document.body.dataset.accountType || 'users';
let accounts = [];
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)');

function applySystemTheme() {
  document.documentElement.dataset.theme = systemAppearance.matches ? 'dark' : 'light';
}
applySystemTheme();
systemAppearance.addEventListener('change', applySystemTheme);

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function renderAccounts() {
  const query = search.value.trim().toLowerCase();
  const shown = accounts.filter((user) => [user.fullName, user.email, user.role, user.phone].some((value) => String(value || '').toLowerCase().includes(query)));
  tableBody.innerHTML = shown.map((user) => {
    const initials = String(user.fullName || '?').trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join('').toUpperCase();
    const joined = user.createdAt ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(user.createdAt)) : '—';
    const isActive = user.isActive !== false && Number(user.isActive) !== 0;
    const isOnline = user.isOnline === true || Number(user.isOnline) === 1;
    const statusCell = accountType === 'users'
      ? `<td><span class="status-pill ${isOnline ? 'status-online' : 'status-offline'}">${isOnline ? 'Online' : 'Offline'}</span></td>`
      : `<td><span class="status-pill ${isActive ? 'status-active' : 'status-inactive'}">${isActive ? 'Active' : 'Inactive'}</span></td>`;
    const accountCell = accountType === 'users' ? `<td><span class="status-pill ${isActive ? 'status-active' : 'status-inactive'}">${isActive ? 'Active' : 'Inactive'}</span></td>` : '';
    const action = accountType === 'users' ? `<td><button class="row-action" type="button" data-user-id="${escapeHtml(user.id)}" data-next-active="${!isActive}">${isActive ? 'Deactivate' : 'Activate'}</button></td>` : '';
    return `<tr><td><span class="person-cell"><span class="person-avatar">${escapeHtml(initials)}</span><span class="person-name">${escapeHtml(user.fullName)}<small>Account #${escapeHtml(user.id)}</small></span></span></td><td>${escapeHtml(user.email)}</td><td><span class="role-chip">${escapeHtml(user.role)}</span></td><td>${escapeHtml(user.phone || '—')}</td>${statusCell}${accountCell}<td>${escapeHtml(joined)}</td>${action}</tr>`;
  }).join('');
  message.hidden = shown.length > 0;
  if (!shown.length) message.textContent = query ? 'No accounts match your search.' : 'No user accounts found.';
  tableWrap.hidden = shown.length === 0;
}

async function loadAccounts() {
  try {
    const response = await fetch(`/api/admin/${accountType}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Could not load user accounts.');
    accounts = Array.isArray(payload.users) ? payload.users : [];
    accountCount.textContent = String(accounts.length);
    renderAccounts();
  } catch (error) {
    accountCount.textContent = '—';
    tableWrap.hidden = true;
    message.hidden = false;
    message.textContent = error.message;
  }
}

async function loadStaffCount() {
  const badge = document.querySelector('#staff-nav-count');
  if (!badge) return;
  try {
    const response = await fetch('/api/admin/staff');
    if (!response.ok) return;
    const payload = await response.json();
    badge.textContent = String(Array.isArray(payload.users) ? payload.users.length : 0).padStart(2, '0');
  } catch { /* Keep the last known staff count when the API is unavailable. */ }
}

async function loadComplaintCount() {
  try {
    const response = await fetch('/api/admin/complaints');
    if (!response.ok) return;
    const payload = await response.json();
    const open = (Array.isArray(payload.complaints) ? payload.complaints : []).filter((complaint) => !['resolved', 'closed'].includes(complaint.status)).length;
    const badge = document.querySelector('#complaint-nav-count');
    if (badge) badge.textContent = String(open).padStart(2, '0');
  } catch { /* Keep the default count when complaint data is unavailable. */ }
}

search.addEventListener('input', renderAccounts);
tableBody.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-user-id]');
  if (!button) return;
  button.disabled = true;
  const isActive = button.dataset.nextActive === 'true';
  try {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(button.dataset.userId)}/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Could not update the user account.');
    const user = accounts.find((account) => String(account.id) === button.dataset.userId);
    if (user) user.isActive = payload.isActive;
    renderAccounts();
  } catch (error) {
    message.hidden = false;
    message.textContent = error.message;
    button.disabled = false;
  }
});

window.addEventListener('focus', () => {
  loadAccounts();
  loadComplaintCount();
  loadStaffCount();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    loadAccounts();
    loadComplaintCount();
    loadStaffCount();
  }
});
window.setInterval(() => {
  if (document.visibilityState === 'visible') {
    loadAccounts();
    loadComplaintCount();
    loadStaffCount();
  }
}, 30000);

const toggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
toggle.addEventListener('click', () => {
  const open = sidebar.classList.toggle('is-open');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});
loadAccounts();
loadComplaintCount();
loadStaffCount();
