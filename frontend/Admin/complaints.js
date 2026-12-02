(() => {
const tableBody = document.querySelector('#complaint-table');
const tableWrap = document.querySelector('#complaint-table-wrap');
const message = document.querySelector('#complaint-message');
const search = document.querySelector('#complaint-search');
const filter = document.querySelector('#complaint-filter');
const labels = { received: 'Received', assigned: 'Assigned', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
let complaints = [];
let staffMembers = [];
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)');

function applySystemTheme() {
  document.documentElement.dataset.theme = systemAppearance.matches ? 'dark' : 'light';
}
applySystemTheme();
systemAppearance.addEventListener('change', applySystemTheme);

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const nextStatus = (status) => status === 'received' ? 'assigned' : status === 'assigned' ? 'in_progress' : status === 'in_progress' ? 'resolved' : null;

async function readApiResponse(response, fallbackMessage) {
  const body = await response.text();
  let payload;
  try {
    payload = body ? JSON.parse(body) : {};
  } catch {
    if (response.status === 404) {
      throw new Error('The assignment API was not found. Restart server.js so it loads the latest changes.');
    }
    throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(payload.error || fallbackMessage);
  return payload;
}

function renderComplaints() {
  const query = search.value.trim().toLowerCase();
  const shown = complaints.filter((item) => (filter.value === 'all' || item.status === filter.value) &&
    [item.referenceCode, item.issueType, item.reportedBy, item.email, item.location, item.description, item.assignedStaff].some((value) => String(value || '').toLowerCase().includes(query)));
  tableBody.innerHTML = shown.map((item) => {
    const next = nextStatus(item.status);
    const activeStaff = staffMembers.filter((staff) => staff.isActive !== false && Number(staff.isActive) !== 0);
    const assignmentControl = item.status === 'received' || item.status === 'assigned'
      ? `<div class="complaint-assignment"><select aria-label="Assign ${escapeHtml(item.referenceCode)} to staff" data-staff-select="${escapeHtml(item.id)}"><option value="">${activeStaff.length ? 'Select staff' : 'No active staff'}</option>${activeStaff.map((staff) => `<option value="${escapeHtml(staff.id)}"${String(staff.id) === String(item.assignedStaffId || '') ? ' selected' : ''}>${escapeHtml(staff.fullName)}</option>`).join('')}</select><button class="row-action" type="button" data-assign-complaint="${escapeHtml(item.id)}" ${activeStaff.length ? '' : 'disabled'}>${item.assignedStaff ? 'Reassign' : 'Assign'}</button></div>`
      : '<span class="complaint-complete">—</span>';
    return `<tr><td>${escapeHtml(item.description)}<small class="table-subtitle">${escapeHtml(item.referenceCode)}</small></td><td>${escapeHtml(item.issueType)}</td><td>${escapeHtml(item.reportedBy)}<small class="table-subtitle">${escapeHtml(item.email)}</small></td><td>${escapeHtml(item.location)}</td><td><span class="status-pill status-${escapeHtml(item.status)}">${escapeHtml(labels[item.status] || item.status)}</span></td><td>${item.assignedStaff ? escapeHtml(item.assignedStaff) : '<span class="table-subtitle">Unassigned</span>'}</td><td>${next && next !== 'assigned' ? `<button class="row-action" type="button" data-complaint-id="${escapeHtml(item.id)}" data-next-status="${next}">${next === 'in_progress' ? 'Start' : 'Resolve'}</button>` : assignmentControl}</td></tr>`;
  }).join('');
  message.hidden = shown.length > 0;
  if (!shown.length) message.textContent = query || filter.value !== 'all' ? 'No complaints match your filters.' : 'No complaints have been reported yet.';
  tableWrap.hidden = shown.length === 0;
  const open = complaints.filter((item) => !['resolved', 'closed'].includes(item.status)).length;
  ['#complaint-count', '#open-count', '#open-complaints', '#complaint-nav-count'].forEach((selector) => {
    const counter = document.querySelector(selector);
    if (counter) counter.textContent = String(open).padStart(2, '0');
  });
}

async function loadComplaints() {
  try {
    const response = await fetch('/api/admin/complaints');
    const payload = await readApiResponse(response, 'Could not load complaints.');
    complaints = Array.isArray(payload.complaints) ? payload.complaints : [];
    renderComplaints();
  } catch (error) {
    ['#complaint-count', '#open-count', '#open-complaints', '#complaint-nav-count'].forEach((selector) => {
      const counter = document.querySelector(selector);
      if (counter) counter.textContent = '—';
    });
    tableWrap.hidden = true;
    message.hidden = false;
    message.textContent = error.message;
  }
}

async function loadStaff() {
  try {
    const response = await fetch('/api/admin/staff');
    const payload = await readApiResponse(response, 'Could not load staff accounts.');
    staffMembers = Array.isArray(payload.users) ? payload.users : [];
    renderComplaints();
  } catch (error) {
    staffMembers = [];
    renderComplaints();
    message.hidden = false;
    message.textContent = `${error.message} Staff assignment is unavailable.`;
  }
}

tableBody.addEventListener('click', async (event) => {
  const assignButton = event.target.closest('[data-assign-complaint]');
  if (assignButton) {
    const item = complaints.find((complaint) => String(complaint.id) === assignButton.dataset.assignComplaint);
    const staffSelect = [...tableBody.querySelectorAll('[data-staff-select]')]
      .find((select) => select.dataset.staffSelect === assignButton.dataset.assignComplaint);
    if (!item || !staffSelect || !staffSelect.value) {
      message.hidden = false;
      message.textContent = 'Select an active staff member before assigning this complaint.';
      return;
    }
    assignButton.disabled = true;
    try {
      const response = await fetch(`/api/admin/complaints/${encodeURIComponent(item.id)}/assignment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: staffSelect.value }),
      });
      const payload = await readApiResponse(response, 'Could not assign the complaint.');
      item.status = payload.status;
      item.assignedStaffId = payload.staffId;
      item.assignedStaff = payload.staffName;
      renderComplaints();
    } catch (error) {
      assignButton.disabled = false;
      message.hidden = false;
      message.textContent = error.message;
    }
    return;
  }
  const button = event.target.closest('[data-complaint-id]');
  if (!button) return;
  button.disabled = true;
  try {
    const response = await fetch(`/api/admin/complaints/${encodeURIComponent(button.dataset.complaintId)}/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: button.dataset.nextStatus }),
    });
    const payload = await readApiResponse(response, 'Could not update the complaint.');
    const item = complaints.find((complaint) => String(complaint.id) === button.dataset.complaintId);
    if (item) item.status = payload.status;
    renderComplaints();
  } catch (error) {
    button.disabled = false;
    message.hidden = false;
    message.textContent = error.message;
  }
});

search.addEventListener('input', renderComplaints);
filter.addEventListener('change', renderComplaints);
if (tableBody) {
  const toggle = document.querySelector('#menu-toggle');
  const sidebar = document.querySelector('#sidebar');
  toggle.addEventListener('click', () => {
    const open = sidebar.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
}
loadComplaints();
loadStaff();
})();
