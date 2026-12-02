const requests = [];
const requestGrid = document.querySelector('#request-list');
const requestMessage = document.querySelector('#request-message');
const staffMessage = document.querySelector('#staff-message');
const search = document.querySelector('#request-search');
const filter = document.querySelector('#request-filter');
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)');
let staffMembers = [];
let loadingRequests = false;
let toastTimer;

function applySystemTheme() {
  document.documentElement.dataset.theme = systemAppearance.matches ? 'dark' : 'light';
}
applySystemTheme();
systemAppearance.addEventListener('change', applySystemTheme);

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const statusLabels = {
  received: 'Received',
  assigned: 'Assigned',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
const nextStatuses = { assigned: 'in_progress', in_progress: 'completed' };

function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

function updateOpenCount() {
  const openCount = requests.filter((request) => !['completed', 'cancelled'].includes(request.status)).length;
  document.querySelector('#open-request-count').textContent = String(openCount);
  document.querySelector('#request-nav-count').textContent = String(openCount).padStart(2, '0');
}

function renderRequests() {
  const query = search.value.trim().toLowerCase();
  const selectedStatus = filter.value;
  const filtered = requests.filter((request) => {
    const matchesQuery = [request.referenceCode, request.serviceType, request.requestedBy, request.address, request.details, request.assignedStaff]
      .some((value) => String(value ?? '').toLowerCase().includes(query));
    return matchesQuery && (selectedStatus === 'all' || request.status === selectedStatus);
  });

  requestGrid.innerHTML = filtered.map((request) => {
    const next = nextStatuses[request.status];
    const action = next
      ? `<button type="button" data-request-id="${escapeHtml(request.id)}" data-next-status="${next}">${next === 'in_progress' ? 'Start work' : 'Mark complete'}</button>`
      : request.status === 'received' ? '' : request.status === 'cancelled' ? '<span class="request-done">Cancelled</span>' : '<span class="request-done">Complete</span>';
    const canAssign = ['received', 'assigned'].includes(request.status);
    const activeStaff = staffMembers.filter((staff) => staff.isActive !== false && Number(staff.isActive) !== 0);
    const assignmentControl = canAssign
      ? `<div class="request-assignment"><label><span class="sr-only">Assign ${escapeHtml(request.referenceCode)} to staff</span><select data-staff-select="${escapeHtml(request.id)}"><option value="">${activeStaff.length ? 'Select staff' : 'No active staff'}</option>${activeStaff.map((staff) => `<option value="${escapeHtml(staff.id)}"${String(staff.id) === String(request.assignedStaffId || '') ? ' selected' : ''}>${escapeHtml(staff.fullName)}</option>`).join('')}</select></label><button type="button" data-assign-request="${escapeHtml(request.id)}" ${activeStaff.length ? '' : 'disabled'}>${request.assignedStaff ? 'Reassign' : 'Assign staff'}</button></div>`
      : '';
    const statusClass = request.status === 'completed' ? 'completed' : request.status === 'cancelled' ? 'cancelled' : request.status;
    const createdAt = request.createdAt ? new Date(request.createdAt) : null;
    const requestDate = createdAt && !Number.isNaN(createdAt.getTime())
      ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(createdAt)
      : 'Date unavailable';
    return `<article class="request-card">
      <div class="request-head"><span class="request-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/></svg></span><span class="status-pill status-${statusClass}">${statusLabels[request.status] || escapeHtml(request.status)}</span></div>
      <small class="work-id">${escapeHtml(request.referenceCode)}</small><h3>${escapeHtml(request.serviceType)}</h3>
      <p>${escapeHtml(request.details || 'No additional details provided.')}</p>
      <div class="request-bottom"><div class="request-address">REQUESTED BY<strong>${escapeHtml(request.requestedBy)}</strong></div><div class="request-address">SUBMITTED<strong>${requestDate}</strong></div></div>
      <div class="request-bottom"><div class="request-address">LOCATION<strong>${escapeHtml(request.address)}</strong></div><div class="request-actions">${action}</div></div>
      <div class="request-bottom request-assignment-row"><div class="request-address">ASSIGNED STAFF<strong>${escapeHtml(request.assignedStaff || 'Unassigned')}</strong></div>${assignmentControl}</div>
    </article>`;
  }).join('');

  requestMessage.hidden = filtered.length > 0;
  requestMessage.textContent = requests.length
    ? 'No sanitation requests match your search or status filter.'
    : 'No sanitation requests. User requests will appear here when submitted.';
  updateOpenCount();
}

async function loadRequests() {
  if (loadingRequests) return;
  loadingRequests = true;
  requestMessage.hidden = false;
  requestMessage.textContent = 'Loading sanitation requests…';
  try {
    const [requestsResponse, staffResponse] = await Promise.all([
      fetch('/api/admin/sanitation-requests'),
      fetch('/api/admin/staff'),
    ]);
    const [data, staffData] = await Promise.all([requestsResponse.json(), staffResponse.json()]);
    if (!requestsResponse.ok) throw new Error(data.error || 'Could not load sanitation requests.');
    if (!staffResponse.ok) {
      staffMessage.hidden = false;
      staffMessage.textContent = `${staffData.error || 'Could not load staff accounts.'} Staff assignment is unavailable.`;
      staffMembers = [];
    } else {
      staffMembers = Array.isArray(staffData.users) ? staffData.users : [];
      staffMessage.hidden = true;
    }
    requests.splice(0, requests.length, ...(Array.isArray(data.requests) ? data.requests : []));
    renderRequests();
  } catch (error) {
    requestGrid.replaceChildren();
    requestMessage.hidden = false;
    requestMessage.textContent = error.message || 'Could not load sanitation requests.';
    document.querySelector('#open-request-count').textContent = '—';
    document.querySelector('#request-nav-count').textContent = '—';
  } finally {
    loadingRequests = false;
  }
}

search.addEventListener('input', renderRequests);
filter.addEventListener('change', renderRequests);
requestGrid.addEventListener('click', async (event) => {
  const assignButton = event.target.closest('[data-assign-request]');
  if (assignButton) {
    const request = requests.find((item) => String(item.id) === assignButton.dataset.assignRequest);
    const staffSelect = [...requestGrid.querySelectorAll('[data-staff-select]')]
      .find((select) => select.dataset.staffSelect === assignButton.dataset.assignRequest);
    if (!request || !staffSelect || !staffSelect.value) {
      showToast('Select an active staff member before assigning this request.');
      return;
    }
    assignButton.disabled = true;
    try {
      const response = await fetch(`/api/admin/sanitation-requests/${encodeURIComponent(request.id)}/assignment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: staffSelect.value }),
      });
      const data = await response.json();
      if (response.status === 404) {
        throw new Error('The running server does not have the sanitation assignment API yet. Restart server.js, then refresh this page.');
      }
      if (!response.ok) throw new Error(data.error || 'Could not assign the sanitation request.');
      request.status = data.status;
      request.assignedStaffId = data.staffId;
      request.assignedStaff = data.staffName;
      renderRequests();
      showToast(`${request.referenceCode} assigned to ${data.staffName}.`);
    } catch (error) {
      assignButton.disabled = false;
      showToast(error.message || 'Could not assign the sanitation request.');
    }
    return;
  }
  const button = event.target.closest('[data-request-id]');
  if (!button) return;
  const request = requests.find((item) => String(item.id) === button.dataset.requestId);
  if (!request) return;

  const previousStatus = request.status;
  button.disabled = true;
  try {
    const response = await fetch(`/api/admin/sanitation-requests/${encodeURIComponent(request.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: button.dataset.nextStatus }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not update the sanitation request.');
    request.status = data.status;
    renderRequests();
    showToast(`${request.referenceCode} marked ${statusLabels[data.status]?.toLowerCase() || data.status}.`);
  } catch (error) {
    request.status = previousStatus;
    renderRequests();
    showToast(error.message || 'Could not update the sanitation request.');
  }
});

const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
menuToggle.addEventListener('click', () => {
  const open = sidebar.classList.toggle('is-open');
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});

document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
}).format(new Date()).toUpperCase();
loadRequests();
