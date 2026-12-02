const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
const mobileScrim = document.querySelector('#mobile-scrim');
const toast = document.querySelector('#toast');
const resultDialog = document.querySelector('#result-dialog');
const profileToggle = document.querySelector('#profile-toggle');
const profileDropdown = document.querySelector('#profile-dropdown');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let toastTimer;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

function applySystemTheme() {
  const dark = systemTheme ? systemTheme.matches : false;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) metaThemeColor.content = dark ? '#111c1a' : '#123b3a';
}
if (systemTheme) systemTheme.addEventListener('change', applySystemTheme);
applySystemTheme();

if (profileToggle && profileDropdown) {
  function setProfileOpen(isOpen) {
    profileDropdown.hidden = !isOpen;
    profileToggle.setAttribute('aria-expanded', String(isOpen));
    profileToggle.setAttribute('aria-label', isOpen ? 'Close account profile' : 'Open account profile');
  }

  profileToggle.addEventListener('click', () => setProfileOpen(profileToggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.profile-control')) setProfileOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !profileDropdown.hidden) {
      setProfileOpen(false);
      profileToggle.focus();
    }
  });
  profileDropdown.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setProfileOpen(false)));

  const profileSettings = document.querySelector('#profile-settings');
  if (profileSettings) {
    profileSettings.addEventListener('click', () => {
      setProfileOpen(false);
      showToast('Account settings are not available in this preview.');
    });
  }
}

if (sidebar && mobileScrim && menuToggle) {
  function setMenuOpen(isOpen) {
    sidebar.classList.toggle('is-open', isOpen);
    mobileScrim.classList.toggle('is-visible', isOpen);
    mobileScrim.hidden = !isOpen;
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
    document.body.classList.toggle('menu-open', isOpen);
  }

  menuToggle.addEventListener('click', () => setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true'));
  mobileScrim.addEventListener('click', () => setMenuOpen(false));
}

fetch('/api/auth/me').then((response) => response.ok ? response.json() : null).then((data) => {
  const fullName = data?.user?.fullName;
  if (!fullName) return;
  const profileName = document.querySelector('.profile-name');
  const profileCardName = document.querySelector('#profile-card-name');
  if (profileName) profileName.textContent = fullName;
  if (profileCardName) profileCardName.textContent = fullName;
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  document.querySelectorAll('.account-avatar, .profile-card-avatar').forEach((avatar) => { avatar.textContent = initials; });
}).catch(() => {});

const serviceSelect = document.querySelector('#service-type');
const requestedService = new URLSearchParams(window.location.search).get('service');
if (serviceSelect && requestedService && Array.from(serviceSelect.options).some((option) => option.value === requestedService)) {
  serviceSelect.value = requestedService;
  const serviceAddress = document.querySelector('#service-address');
  if (serviceAddress) serviceAddress.focus({ preventScroll: true });
}

const sanitationForm = document.querySelector('#sanitation-form');
if (sanitationForm) {
  sanitationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    try {
      const response = await fetch('/api/user/sanitation-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Your request could not be saved. Please try again.');
      const dialogKicker = document.querySelector('#dialog-kicker');
      const dialogTitle = document.querySelector('#dialog-title');
      const dialogCopy = document.querySelector('#dialog-copy');
      const referenceNumber = document.querySelector('#reference-number');
      if (dialogKicker) dialogKicker.textContent = 'REQUEST RECEIVED';
      if (dialogTitle) dialogTitle.textContent = 'Your service request is saved.';
      if (dialogCopy) dialogCopy.textContent = 'Your ward team has received the service request.';
      if (referenceNumber) referenceNumber.textContent = result.reference;
      if (resultDialog) resultDialog.showModal();
      form.reset();
    } catch (error) {
      showToast(error.message);
    }
  });
}

const dialogCloseButton = document.querySelector('.dialog-close');
if (dialogCloseButton && resultDialog) dialogCloseButton.addEventListener('click', () => resultDialog.close());
const dialogDoneButton = document.querySelector('.dialog-done');
if (dialogDoneButton && resultDialog) dialogDoneButton.addEventListener('click', () => resultDialog.close());
if (resultDialog) resultDialog.addEventListener('click', (event) => { if (event.target === resultDialog) resultDialog.close(); });
