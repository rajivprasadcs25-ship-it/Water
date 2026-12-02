const complaints = [];
const statusNames = { pending: 'Pending', 'in-progress': 'In progress', resolved: 'Resolved' };
const priorityNames = { high: 'HIGH PRIORITY', medium: 'MEDIUM', low: 'LOW' };
const complaintList = document.querySelector('#complaint-list');
const toast = document.querySelector('#toast');
let toastTimer;
let staffName = document.querySelector('.profile-copy strong')?.textContent?.trim() || 'Staff member';
let loadingAssignedComplaints = false;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function statusControl(item) {
  return `<label class="sr-only" for="status-${item.id}">Update ${escapeHtml(item.id)} status</label><select class="status-select" id="status-${item.id}" data-status-id="${item.id}" aria-label="Update status for ${escapeHtml(item.title)}">${Object.entries(statusNames).map(([value, label]) => `<option value="${value}" ${item.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
}

function renderComplaints() {
  if (!complaintList) return;
  const workSearch = document.querySelector('#work-search');
  const statusFilter = document.querySelector('#status-filter');
  const query = workSearch ? workSearch.value.trim().toLowerCase() : '';
  const filter = statusFilter ? statusFilter.value : 'all';
  const filtered = complaints.filter((item) => `${item.id} ${item.title} ${item.type} ${item.address}`.toLowerCase().includes(query) && (filter === 'all' || item.status === filter));
  const emptyState = complaints.length && (query || filter !== 'all')
    ? '<div class="empty-state"><strong>No matching complaints found</strong>Try a different search or status filter.</div>'
    : '<div class="empty-state"><strong>No complaints assigned yet</strong>New complaints assigned to your staff account will appear here.</div>';
  complaintList.innerHTML = filtered.length ? filtered.map((item) => `<article class="work-card"><div class="work-main"><div class="work-card-top"><span class="work-id">${item.id}</span><span class="work-type">${escapeHtml(item.type)}</span><span class="priority ${item.priority}">${priorityNames[item.priority]}</span><span class="status-pill status-${item.status}">${statusNames[item.status]}</span></div><h3 class="work-title">${escapeHtml(item.title)}</h3><div class="work-meta"><span>${escapeHtml(item.address)}</span><span>Assigned ${escapeHtml(item.assigned)}</span></div></div><div class="work-actions">${statusControl(item)}<button class="detail-button" type="button" data-detail-id="${item.id}">View details</button></div></article>`).join('') : emptyState;
  const openCount = complaints.filter((item) => item.status !== 'resolved').length;
  const countElement = document.querySelector('#open-count');
  if (countElement) countElement.textContent = String(openCount);
}

function showDetails(id) {
  const item = complaints.find((complaint) => complaint.id === id);
  if (!item) return;
  const dialogContent = document.querySelector('#dialog-content');
  const detailDialog = document.querySelector('#detail-dialog');
  if (!dialogContent || !detailDialog) return;
  dialogContent.innerHTML = `<span class="work-id">${item.id} · ASSIGNED COMPLAINT</span><h2 id="dialog-title">${escapeHtml(item.title)}</h2><span class="status-pill status-${item.status}">${statusNames[item.status]}</span><p>${escapeHtml(item.description)}</p><div class="detail-grid"><div class="detail-cell"><small>Location</small><strong>${escapeHtml(item.address)}</strong></div><div class="detail-cell"><small>Reported</small><strong>${escapeHtml(item.reported)}</strong></div><div class="detail-cell"><small>Priority</small><strong>${priorityNames[item.priority]}</strong></div><div class="detail-cell"><small>Assigned to</small><strong>${escapeHtml(staffName)} · Ward 06</strong></div></div>${item.status !== 'resolved' ? `<div class="dialog-action">${statusControl(item)}</div>` : ''}`;
  detailDialog.showModal();
}

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

const workSearch = document.querySelector('#work-search');
if (workSearch) workSearch.addEventListener('input', renderComplaints);
const statusFilter = document.querySelector('#status-filter');
if (statusFilter) statusFilter.addEventListener('change', renderComplaints);
document.addEventListener('change', (event) => {
  const select = event.target.closest('[data-status-id]');
  if (!select) return;
  const item = complaints.find((complaint) => complaint.id === select.dataset.statusId);
  if (!item) return;
  const previousStatus = item.status;
  select.disabled = true;
  fetch(`/api/staff/work/${encodeURIComponent(item.id)}/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: select.value }),
  }).then(async (response) => {
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update work status.');
    item.status = select.value;
    renderComplaints();
  }).catch((error) => {
    item.status = previousStatus;
    renderComplaints();
    showToast(error.message || 'Could not update work status.');
  });
});
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-detail-id]');
  if (button) showDetails(button.dataset.detailId);
});
const dialogClose = document.querySelector('#dialog-close');
const detailDialog = document.querySelector('#detail-dialog');
if (dialogClose && detailDialog) dialogClose.addEventListener('click', () => detailDialog.close());
if (detailDialog) detailDialog.addEventListener('click', (event) => { if (event.target === event.currentTarget) event.currentTarget.close(); });

const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
if (menuToggle && sidebar) {
  menuToggle.addEventListener('click', () => {
    const open = sidebar.classList.toggle('is-open');
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
}
const profileButton = document.querySelector('#profile-button');
const profileMenu = document.querySelector('#profile-menu');
if (profileButton && profileMenu) {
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
}

(async () => {
  try {
    const response = await fetch('/api/auth/me');
    if (!response.ok) return;
    const { user } = await response.json();
    if (!user?.fullName) return;
    staffName = user.fullName.trim();
    if (profileButton) {
      const profileCopyName = profileButton.querySelector('.profile-copy strong');
      if (profileCopyName) profileCopyName.textContent = user.fullName;
      const avatar = profileButton.querySelector('.avatar');
      if (avatar) {
        const initials = staffName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
        avatar.textContent = initials;
      }
    }
    const cardName = document.querySelector('#profile-card-name');
    if (cardName) cardName.textContent = user.fullName;
    const profileCardAvatar = document.querySelector('.profile-card-avatar');
    if (profileCardAvatar) {
      const initials = staffName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
      profileCardAvatar.textContent = initials;
    }
  } catch { /* Keep the default profile if the account service is unavailable. */ }
})();

async function loadAssignedComplaints() {
  if (loadingAssignedComplaints) return;
  loadingAssignedComplaints = true;
  const refreshButton = document.querySelector('#refresh-work');
  if (refreshButton) {
    refreshButton.disabled = true;
    refreshButton.textContent = 'Refreshing…';
  }
  try {
    const response = await fetch('/api/staff/work');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load assigned complaints.');
    const assignedItems = Array.isArray(data.items) ? data.items : [];
    complaints.splice(0, complaints.length, ...assignedItems.filter((item) => item.workType === 'complaint').map((item) => ({ ...item, reported: formatWorkDate(item.reportedAt), assigned: formatWorkDate(item.assignedAt) })));
    const openRequests = assignedItems.filter((item) => item.workType === 'request' && !['resolved', 'completed', 'cancelled'].includes(item.status)).length;
    document.querySelectorAll('[data-count="requests"]').forEach((node) => { node.textContent = String(openRequests); });
    renderComplaints();
  } catch (error) {
    showToast(error.message || 'Could not load assigned complaints.');
  } finally {
    loadingAssignedComplaints = false;
    if (refreshButton) {
      refreshButton.disabled = false;
      refreshButton.textContent = 'Refresh';
    }
  }
}

function formatWorkDate(value) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : new Intl.DateTimeFormat('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
}

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applySystemTheme() { document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light'; }
applySystemTheme();
if (systemTheme) systemTheme.addEventListener('change', applySystemTheme);
document.querySelector('#refresh-work')?.addEventListener('click', loadAssignedComplaints);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadAssignedComplaints();
});
window.addEventListener('focus', loadAssignedComplaints);
window.setInterval(() => {
  if (document.visibilityState === 'visible') loadAssignedComplaints();
}, 20000);
loadAssignedComplaints();
