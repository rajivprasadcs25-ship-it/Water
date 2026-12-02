const profileButton = document.querySelector('#profile-button');
const profileMenu = document.querySelector('#profile-menu');
let profileToastTimer;

function showProfileToast(message) {
  let toast = document.querySelector('#toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(profileToastTimer);
  profileToastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

if (profileButton && profileMenu) {
  profileButton.addEventListener('click', () => {
    const open = profileMenu.hidden;
    profileMenu.hidden = !open;
    profileButton.setAttribute('aria-expanded', String(open));
    profileButton.setAttribute('aria-label', open ? 'Close administrator profile' : 'Open administrator profile');
  });

  document.querySelector('#settings-trigger')?.addEventListener('click', () => {
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    profileButton.setAttribute('aria-label', 'Open administrator profile');
    showProfileToast('Administrator settings are ready to connect.');
  });

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.profile-control')) {
      profileMenu.hidden = true;
      profileButton.setAttribute('aria-expanded', 'false');
      profileButton.setAttribute('aria-label', 'Open administrator profile');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || profileMenu.hidden) return;
    profileMenu.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    profileButton.setAttribute('aria-label', 'Open administrator profile');
    profileButton.focus();
  });

  (async () => {
    try {
      const response = await fetch('/api/auth/me');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load administrator profile.');
      const fullName = data.user?.fullName?.trim();
      if (!fullName) return;

      const initials = fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
      profileButton.querySelector('.profile-copy strong').textContent = fullName;
      profileButton.querySelector('.avatar').textContent = initials;
      profileMenu.querySelector('#profile-card-name').textContent = fullName;
      profileMenu.querySelector('.profile-card-avatar').textContent = initials;

      const welcomeTitle = document.querySelector('.welcome-row h1');
      if (welcomeTitle) {
        const punctuation = document.createElement('span');
        punctuation.textContent = '.';
        welcomeTitle.replaceChildren(document.createTextNode(`Welcome back, ${fullName}`), punctuation);
      }
    } catch (error) {
      showProfileToast(error.message || 'Could not load administrator profile.');
    }
  })();
}
