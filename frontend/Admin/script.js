const toast = document.querySelector('#toast');
let toastTimer;
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)');

function applySystemTheme() {
  document.documentElement.dataset.theme = systemAppearance.matches ? 'dark' : 'light';
}

applySystemTheme();
systemAppearance.addEventListener('change', applySystemTheme);

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

async function loadAccountCounts() {
  const [usersResponse, staffResponse] = await Promise.allSettled([
    fetch('/api/admin/users').then((response) => response.ok ? response.json() : Promise.reject()),
    fetch('/api/admin/staff').then((response) => response.ok ? response.json() : Promise.reject()),
  ]);
  if (usersResponse.status === 'fulfilled') document.querySelector('#user-count').textContent = String(usersResponse.value.users.length).padStart(2, '0');
  if (staffResponse.status === 'fulfilled') document.querySelector('#user-nav-count').textContent = String(staffResponse.value.users.length).padStart(2, '0');
}

async function loadDashboardData() {
  try {
    const response = await fetch('/api/admin/dashboard');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load admin dashboard data.');
    const counts = data.counts || {};
    document.querySelector('#user-count').textContent = String(counts.userCount || 0).padStart(2, '0');
    document.querySelector('#open-complaints').textContent = String(counts.openComplaints || 0).padStart(2, '0');
    document.querySelector('#open-requests').textContent = String(counts.openRequests || 0).padStart(2, '0');
    document.querySelector('#request-nav-count').textContent = String(counts.openRequests || 0).padStart(2, '0');
    document.querySelector('.summary-primary .summary-trend').textContent = `${counts.activeUserCount || 0} active accounts`;
    const coverage = Number(counts.coverage || 0);
    document.querySelector('.water-grid .data-card:first-child > strong').innerHTML = `${coverage}<span>%</span>`;
    document.querySelector('.water-grid .data-card:first-child .meter > span').style.width = `${coverage}%`;
    const quality = data.quality;
    const qualityLabel = quality?.result ? quality.result[0].toUpperCase() + quality.result.slice(1) : 'No data';
    document.querySelector('.summary-word').textContent = qualityLabel;
    const qualityCard = document.querySelector('.quality-symbol').closest('.data-card');
    qualityCard.querySelector('strong').textContent = qualityLabel;
    qualityCard.querySelector('small').textContent = quality?.testedAt
      ? `Most recent test · ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(quality.testedAt))}`
      : 'No water quality test recorded';
    const qualityFoot = qualityCard.querySelector('.quality-foot');
    qualityFoot.replaceChildren();
    const indicator = document.createElement('span');
    indicator.className = 'quality-indicator';
    qualityFoot.append(indicator, document.createTextNode(quality ? `Chlorine ${Number(quality.freeChlorine).toFixed(1)} mg/L · pH ${Number(quality.phLevel).toFixed(1)}` : 'No test results available'));
    const zones = Array.isArray(data.zones) ? data.zones : [];
    document.querySelector('.zones-card > strong').innerHTML = `${zones.length} <span>active zones</span>`;
    document.querySelector('.zones-card .zone-list').replaceChildren(...zones.map((zone) => {
      const item = document.createElement('span');
      item.textContent = zone.name;
      const indicator = document.createElement('i');
      item.append(indicator);
      return item;
    }));
  } catch (error) {
    showToast(error.message || 'Could not load admin dashboard data.');
  }
}

loadAccountCounts();
loadDashboardData();

document.querySelectorAll('[data-toast]').forEach((button) => button.addEventListener('click', () => showToast(button.dataset.toast)));

const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
menuToggle.addEventListener('click', () => {
  const open = sidebar.classList.toggle('is-open');
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
});
sidebar.querySelectorAll('.nav-link').forEach((link) => link.addEventListener('click', () => {
  sidebar.classList.remove('is-open');
  menuToggle.setAttribute('aria-expanded', 'false');
  sidebar.querySelectorAll('.nav-link').forEach((item) => item.classList.toggle('is-active', item === link));
}));

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebar.classList.contains('is-open')) {
    sidebar.classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }
});

document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase();
