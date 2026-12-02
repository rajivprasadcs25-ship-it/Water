const requests = [];
const statusNames = { pending: 'Pending', 'in-progress': 'In progress', resolved: 'Resolved' };
const requestList = document.querySelector('#request-list');
const toast = document.querySelector('#toast');
let loadingRequests = false;
let requestLoadError = false;
let staffName = 'Staff member';
let toastTimer;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function statusControl(item, context = 'list') {
  const id = `status-${context}-${item.id}`;
  return `<label class="sr-only" for="${id}">Update ${escapeHtml(item.id)} status</label><select class="status-select" id="${id}" data-status-id="${item.id}" aria-label="Update status for ${escapeHtml(item.title)}">${Object.entries(statusNames).map(([value, label]) => `<option value="${value}" ${item.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
}

function renderRequests() {
  if (!requestList) return;
  if (requestLoadError) {
    requestList.innerHTML = '<div class="empty-state"><strong>Could not load service requests</strong>Please refresh to try again.</div>';
    return;
  }
  const query = document.querySelector('#work-search').value.trim().toLowerCase();
  const filter = document.querySelector('#status-filter').value;
  const filtered = requests.filter((item) => `${item.id} ${item.title} ${item.type} ${item.address}`.toLowerCase().includes(query)
    && (filter === 'all' || item.status === filter));
  const emptyState = requests.length
    ? '<div class="empty-state"><strong>No matching requests found</strong>Try a different search or status filter.</div>'
    : '<div class="empty-state"><strong>No service requests assigned yet</strong>New requests assigned to your staff account will appear here.</div>';
  requestList.innerHTML = filtered.length ? filtered.map((item) => `<article class="work-card">
    <div class="work-main"><div class="work-card-top"><span class="work-id">${escapeHtml(item.id)}</span><span class="work-type">${escapeHtml(item.type)}</span><span class="status-pill status-${item.status}">${statusNames[item.status]}</span></div>
    <h3 class="work-title">${escapeHtml(item.title)}</h3><div class="work-meta"><span>${escapeHtml(item.address)}</span><span>Assigned ${escapeHtml(item.assigned)}</span><span>Staff: ${escapeHtml(staffName)}</span></div></div>
    <div class="work-actions">${statusControl(item)}<button class="detail-button" type="button" data-detail-id="${escapeHtml(item.id)}">View details</button></div></article>`).join('') : emptyState;
  const openCount = requests.filter((item) => item.status !== 'resolved').length;
  document.querySelector('#request-count').textContent = String(openCount);
}

function formatWorkDate(value) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : new Intl.DateTimeFormat('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

function showDetails(id) {
  const item = requests.find((request) => request.id === id);
  if (!item) return;
  const dialog = document.querySelector('#detail-dialog');
  const content = document.querySelector('#dialog-content');
  content.innerHTML = `<span class="work-id">${escapeHtml(item.id)} · SERVICE REQUEST</span><h2 id="dialog-title">${escapeHtml(item.title)}</h2><span class="status-pill status-${item.status}">${statusNames[item.status]}</span><p>${escapeHtml(item.description)}</p><div class="detail-grid"><div class="detail-cell"><small>Location</small><strong>${escapeHtml(item.address)}</strong></div><div class="detail-cell"><small>Requested</small><strong>${escapeHtml(item.reported)}</strong></div><div class="detail-cell"><small>Due</small><strong>${escapeHtml(item.due)}</strong></div><div class="detail-cell"><small>Assigned to</small><strong>${escapeHtml(staffName)} · Ward 06</strong></div></div>${item.status !== 'resolved' ? `<div class="dialog-action">${statusControl(item, 'dialog')}</div>` : ''}`;
  if (!dialog.open) dialog.showModal();
}

async function updateStatus(item, status, select) {
  const previousStatus = item.status;
  select.disabled = true;
  try {
    const response = await fetch(`/api/staff/work/${encodeURIComponent(item.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update service request status.');
    item.status = status;
    renderRequests();
    if (document.querySelector('#detail-dialog').open) showDetails(item.id);
    showToast(`${item.id} marked ${statusNames[status].toLowerCase()}.`);
  } catch (error) {
    item.status = previousStatus;
    renderRequests();
    if (document.querySelector('#detail-dialog').open) showDetails(item.id);
    showToast(error.message || 'Could not update service request status.');
  } finally {
    select.disabled = false;
  }
}

async function loadRequests() {
  if (loadingRequests) return;
  loadingRequests = true;
  const refreshButton = document.querySelector('#refresh-work');
  refreshButton.disabled = true;
  refreshButton.textContent = 'Refreshing…';
  try {
    const response = await fetch('/api/staff/work');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load assigned service requests.');
    const items = Array.isArray(data.items) ? data.items : [];
    const assignedRequests = items.filter((item) => item.workType === 'request');
    requests.splice(0, requests.length, ...assignedRequests.map((item) => ({
      ...item,
      reported: formatWorkDate(item.reportedAt),
      assigned: formatWorkDate(item.assignedAt),
      due: formatWorkDate(item.dueAt),
    })));
    requestLoadError = false;
    const openComplaints = items.filter((item) => item.workType === 'complaint' && item.status !== 'resolved').length;
    document.querySelectorAll('[data-count="complaints"]').forEach((node) => { node.textContent = String(openComplaints); });
    renderRequests();
  } catch (error) {
    requestLoadError = true;
    showToast(error.message || 'Could not load assigned service requests.');
    renderRequests();
  } finally {
    loadingRequests = false;
    refreshButton.disabled = false;
    refreshButton.textContent = 'Refresh';
  }
}

document.querySelector('#work-search').addEventListener('input', renderRequests);
document.querySelector('#status-filter').addEventListener('change', renderRequests);
document.querySelector('#refresh-work').addEventListener('click', loadRequests);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadRequests();
});
window.setInterval(() => {
  if (document.visibilityState === 'visible') loadRequests();
}, 15000);
window.addEventListener('focus', loadRequests);

document.addEventListener('change', (event) => {
  const select = event.target.closest('[data-status-id]');
  if (!select) return;
  const item = requests.find((request) => request.id === select.dataset.statusId);
  if (item) updateStatus(item, select.value, select);
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-detail-id]');
  if (button) showDetails(button.dataset.detailId);
});

const detailDialog = document.querySelector('#detail-dialog');
document.querySelector('#dialog-close').addEventListener('click', () => detailDialog.close());
detailDialog.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) detailDialog.close();
});

const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
menuToggle.addEventListener('click', () => {
  const open = sidebar.classList.toggle('is-open');
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});

const profileButton = document.querySelector('#profile-button');
const profileMenu = document.querySelector('#profile-menu');
profileButton.addEventListener('click', () => {
  profileMenu.hidden = !profileMenu.hidden;
  profileButton.setAttribute('aria-expanded', String(!profileMenu.hidden));
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.profile-control')) {
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
  }
});

document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
}).format(new Date()).toUpperCase();

async function loadStaffProfile() {
  try {
    const response = await fetch('/api/auth/me');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load staff profile.');
    if (!data.user?.fullName) return;
    staffName = data.user.fullName.trim();
    document.querySelector('.profile-copy strong').textContent = staffName;
    document.querySelector('.profile-card-identity h2').textContent = staffName;
    const initials = staffName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    document.querySelector('.profile-button .avatar').textContent = initials;
    document.querySelector('.profile-card-avatar').textContent = initials;
    renderRequests();
  } catch (error) {
    showToast(error.message || 'Could not load staff profile.');
  }
}

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applySystemTheme() {
  document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light';
}
applySystemTheme();
systemTheme.addEventListener('change', applySystemTheme);

loadStaffProfile();
loadRequests();
