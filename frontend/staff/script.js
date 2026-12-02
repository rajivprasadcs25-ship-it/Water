const complaints = [];
const requests = [];

const allWork = () => [...complaints, ...requests];
const statusNames = { pending: 'Pending', 'in-progress': 'In progress', resolved: 'Resolved' };
const priorityNames = { high: 'HIGH PRIORITY', medium: 'MEDIUM', low: 'LOW' };
const complaintList = document.querySelector('#complaint-list');
const requestList = document.querySelector('#request-list');
const toast = document.querySelector('#toast');
let toastTimer;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function statusClass(status) { return `status-${status}`; }
function workById(id) { return allWork().find((item) => item.id === id); }

function statusControl(item) {
  return `<label class="sr-only" for="status-${item.id}">Update ${escapeHtml(item.id)} status</label><select class="status-select" id="status-${item.id}" data-status-id="${item.id}" aria-label="Update status for ${escapeHtml(item.title)}">${Object.entries(statusNames).map(([value, label]) => `<option value="${value}" ${item.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
}

function renderComplaints() {
  if (!complaintList) return;
  const query = document.querySelector('#work-search').value.trim().toLowerCase();
  const filter = document.querySelector('#status-filter').value;
  const filtered = complaints.filter((item) => {
    const matchesQuery = `${item.id} ${item.title} ${item.type} ${item.address}`.toLowerCase().includes(query);
    const matchesStatus = filter === 'all' || item.status === filter;
    return matchesQuery && matchesStatus;
  });
  complaintList.innerHTML = filtered.length ? filtered.map((item) => `<article class="work-card">
    <div class="work-main"><div class="work-card-top"><span class="work-id">${item.id}</span><span class="work-type">${escapeHtml(item.type)}</span><span class="priority ${item.priority}">${priorityNames[item.priority]}</span><span class="status-pill ${statusClass(item.status)}">${statusNames[item.status]}</span></div>
    <h3 class="work-title">${escapeHtml(item.title)}</h3><div class="work-meta"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/></svg>${escapeHtml(item.address)}</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Assigned ${escapeHtml(item.assigned)}</span></div></div>
    <div class="work-actions">${statusControl(item)}<button class="detail-button" type="button" data-detail-id="${item.id}">View details</button></div></article>`).join('') : '<div class="empty-state"><strong>No matching work found</strong>Try a different search or status filter.</div>';
}

function renderRequests() {
  if (!requestList) return;
  requestList.innerHTML = requests.length ? requests.map((item) => `<article class="request-card"><div class="request-head"><span class="request-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/></svg></span><span class="status-pill ${statusClass(item.status)}">${statusNames[item.status]}</span></div><span class="work-id">${item.id}</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.description)}</p><div class="request-bottom"><div class="request-address">LOCATION<strong>${escapeHtml(item.address)}</strong></div><div class="request-actions"><button type="button" data-detail-id="${item.id}">Details</button>${item.status === 'resolved' ? '' : `<button type="button" data-request-status="${item.id}">${item.status === 'pending' ? 'Start work' : 'Mark resolved'}</button>`}</div></div></article>`).join('') : '<div class="empty-state"><strong>No service requests assigned</strong>New requests assigned to you will appear here.</div>';
}

function renderCounts() {
  const openComplaints = complaints.filter((item) => item.status !== 'resolved').length;
  const openRequests = requests.filter((item) => item.status !== 'resolved').length;
  const complaintCount = document.querySelector('#open-count');
  const requestCount = document.querySelector('#request-count');
  if (complaintCount) complaintCount.textContent = String(openComplaints).padStart(2, '0');
  if (requestCount) requestCount.textContent = String(openRequests).padStart(2, '0');
  document.querySelectorAll('[data-count="complaints"]').forEach((node) => { node.textContent = String(openComplaints); });
  document.querySelectorAll('[data-count="requests"]').forEach((node) => { node.textContent = String(openRequests); });
}

function renderReportChoices() {
  const select = document.querySelector('#report-work');
  const currentValue = select.value;
  select.innerHTML = '<option value="">Choose a complaint or request</option>' + allWork().filter((item) => item.status !== 'resolved').map((item) => `<option value="${item.id}">${item.id} · ${escapeHtml(item.title)}</option>`).join('');
  if (workById(currentValue) && workById(currentValue).status !== 'resolved') select.value = currentValue;
}

function render() {
  renderComplaints();
  renderRequests();
  renderCounts();
  renderReportChoices();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

async function updateStatus(id, status) {
  const item = workById(id);
  if (!item) return;
  try {
    const response = await fetch(`/api/staff/work/${encodeURIComponent(id)}/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update work status.');
    item.status = status;
    render();
    showToast(`${item.id} marked ${statusNames[status].toLowerCase()}.`);
  } catch (error) {
    showToast(error.message || 'Could not update work status.');
  }
}

function showDetails(id) {
  const item = workById(id);
  if (!item) return;
  const isComplaint = item.id.startsWith('CMP');
  const dialog = document.querySelector('#detail-dialog');
  const content = document.querySelector('#dialog-content');
  content.innerHTML = `<span class="work-id">${item.id} · ${isComplaint ? 'ASSIGNED COMPLAINT' : 'SERVICE REQUEST'}</span><h2 id="dialog-title">${escapeHtml(item.title)}</h2><span class="status-pill ${statusClass(item.status)}">${statusNames[item.status]}</span><p>${escapeHtml(item.description)}</p><div class="detail-grid"><div class="detail-cell"><small>Location</small><strong>${escapeHtml(item.address)}</strong></div><div class="detail-cell"><small>${isComplaint ? 'Reported' : 'Due'}</small><strong>${escapeHtml(isComplaint ? item.reported : item.due)}</strong></div>${isComplaint ? `<div class="detail-cell"><small>Priority</small><strong>${priorityNames[item.priority]}</strong></div>` : ''}<div class="detail-cell"><small>Assigned to</small><strong>Arjun Kumar · Ward 06</strong></div></div>${item.status !== 'resolved' ? `<div class="dialog-action">${statusControl(item)}</div>` : ''}`;
  if (!dialog.open) dialog.showModal();
}

document.addEventListener('change', (event) => {
  const statusSelect = event.target.closest('[data-status-id]');
  if (statusSelect) {
    const { statusId } = statusSelect.dataset;
    updateStatus(statusId, statusSelect.value);
    if (statusSelect.closest('#detail-dialog')) showDetails(statusId);
  }
  if (event.target.matches('#status-filter')) renderComplaints();
  if (event.target.matches('#report-images')) renderImagePreviews(event.target.files);
});

document.addEventListener('click', (event) => {
  const detailButton = event.target.closest('[data-detail-id]');
  if (detailButton) showDetails(detailButton.dataset.detailId);
  const requestButton = event.target.closest('[data-request-status]');
  if (requestButton) {
    const item = workById(requestButton.dataset.requestStatus);
    updateStatus(item.id, item.status === 'pending' ? 'in-progress' : 'resolved');
  }
});

document.querySelector('#work-search')?.addEventListener('input', renderComplaints);
document.querySelector('#dialog-close').addEventListener('click', () => document.querySelector('#detail-dialog').close());
document.querySelector('#detail-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});

document.querySelector('#upload-trigger').addEventListener('click', () => document.querySelector('#report-images').click());

function renderImagePreviews(files) {
  const previewRoot = document.querySelector('#image-previews');
  let imageFiles = Array.from(files || []).filter((file) => file.type.startsWith('image/'));
  if (imageFiles.length > 6) {
    const transfer = new DataTransfer();
    imageFiles.slice(0, 6).forEach((file) => transfer.items.add(file));
    document.querySelector('#report-images').files = transfer.files;
    imageFiles = imageFiles.slice(0, 6);
  }
  previewRoot.replaceChildren();
  imageFiles.forEach((file, index) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const preview = document.createElement('div');
      preview.className = 'preview-item';
      const image = document.createElement('img');
      image.src = reader.result;
      image.alt = `Selected field photo ${index + 1}: ${file.name}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        const input = document.querySelector('#report-images');
        const transfer = new DataTransfer();
        Array.from(input.files).forEach((existing) => { if (existing !== file) transfer.items.add(existing); });
        input.files = transfer.files;
        renderImagePreviews(input.files);
      });
      preview.append(image, remove);
      previewRoot.append(preview);
    });
    reader.readAsDataURL(file);
  });
  if (Array.from(files || []).filter((file) => file.type.startsWith('image/')).length > 6) showToast('You can attach up to 6 photos. The first 6 were selected.');
}

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({ name: file.name, dataUrl: reader.result }));
    reader.addEventListener('error', reject);
    reader.readAsDataURL(file);
  });
}

document.querySelector('#report-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const related = workById(form.elements.work.value);
  const outcome = form.elements.outcome.value;
  if (!related) { showToast('Choose an assigned work item first.'); return; }
  const photos = await Promise.all(Array.from(form.elements.images.files).filter((file) => file.type.startsWith('image/')).slice(0, 6).map(readPhoto));
  const response = await fetch('/api/staff/field-reports', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: related.id, outcome, remarks: form.elements.remarks.value.trim(), photos }),
  });
  const result = await response.json();
  if (!response.ok) { showToast(result.error || 'Could not save the field report.'); return; }
  const photoCount = photos.length;
  if (outcome === 'Work completed') related.status = 'resolved';
  form.reset();
  document.querySelector('#image-previews').replaceChildren();
  render();
  showToast(`Field report saved for ${related.id}${photoCount ? ` with ${photoCount} photo${photoCount === 1 ? '' : 's'}` : ''}.`);
});

const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
menuToggle.addEventListener('click', () => {
  const isOpen = sidebar.classList.toggle('is-open');
  menuToggle.setAttribute('aria-expanded', String(isOpen));
  menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
});
sidebar.querySelectorAll('.nav-link').forEach((link) => link.addEventListener('click', () => {
  sidebar.classList.remove('is-open');
  menuToggle.setAttribute('aria-expanded', 'false');
  sidebar.querySelectorAll('.nav-link').forEach((item) => item.classList.toggle('is-active', item === link));
}));

const profileButton = document.querySelector('#profile-button');
const profileMenu = document.querySelector('#profile-menu');
let staffName = profileButton.querySelector('.profile-copy strong').textContent.trim();
(async () => { try {
  const response = await fetch('/api/auth/me');
  if (!response.ok) return;
  const { user: account } = await response.json();
  if (account?.fullName) {
    staffName = account.fullName.trim();
    profileButton.querySelector('.profile-copy strong').textContent = account.fullName;
    profileMenu.querySelector('#profile-card-name').textContent = account.fullName;
    const initials = account.fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    profileButton.querySelector('.avatar').textContent = initials;
    profileMenu.querySelector('.profile-card-avatar').textContent = initials;
    updateTimeGreeting();
  }
} catch {
  // Keep the page's default profile when saved account data is unavailable.
} })();
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applySystemTheme() {
  document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light';
}
applySystemTheme();
systemTheme.addEventListener('change', applySystemTheme);

profileButton.addEventListener('click', () => {
  const open = profileMenu.hidden;
  profileMenu.hidden = !open;
  profileButton.setAttribute('aria-expanded', String(open));
  profileButton.setAttribute('aria-label', open ? 'Close staff profile' : 'Open staff profile');
});
profileMenu.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
  });
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.profile-control')) {
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    profileButton.setAttribute('aria-label', 'Open staff profile');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !profileMenu.hidden) {
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    profileButton.setAttribute('aria-label', 'Open staff profile');
    profileButton.focus();
  }
});

function updateTimeGreeting() {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const heading = document.querySelector('.welcome-row h1');
  heading.firstChild.textContent = `${greeting}, ${staffName}`;
}

async function loadStaffWork() {
  try {
    const response = await fetch('/api/staff/work');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load assigned work.');
    complaints.splice(0, complaints.length, ...data.items.filter((item) => item.workType === 'complaint').map((item) => ({ ...item, reported: formatStaffDate(item.reportedAt), assigned: formatStaffDate(item.assignedAt) })));
    requests.splice(0, requests.length, ...data.items.filter((item) => item.workType === 'request').map((item) => ({ ...item, due: item.dueAt ? formatStaffDate(item.dueAt) : 'No due date' })));
    document.querySelector('#completed-count').textContent = String(data.stats?.completedThisWeek || 0).padStart(2, '0');
    render();
  } catch (error) {
    showToast(error.message || 'Could not load assigned work.');
  }
}

function formatStaffDate(value) {
  if (!value) return 'Not scheduled';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : new Intl.DateTimeFormat('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
}

updateTimeGreeting();
setInterval(updateTimeGreeting, 60_000);
document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase();
loadStaffWork();
