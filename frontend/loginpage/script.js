const passwordInput = document.querySelector('#password');
const visibilityToggle = document.querySelector('#visibility-toggle');
const loginForm = document.querySelector('#login-form');
const formMessage = document.querySelector('#form-message');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let themePreference = document.documentElement.dataset.themePreference || 'system';

function applyTheme(preference) {
  themePreference = preference;
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = preference === 'system'
    ? (systemTheme.matches ? 'dark' : 'light')
    : preference;
}

if (systemTheme) {
  systemTheme.addEventListener('change', () => {
    if (themePreference === 'system') applyTheme('system');
  });
}

if (visibilityToggle && passwordInput) {
  visibilityToggle.addEventListener('click', () => {
    const shouldShow = passwordInput.type === 'password';
    passwordInput.type = shouldShow ? 'text' : 'password';
    visibilityToggle.setAttribute('aria-label', shouldShow ? 'Hide password' : 'Show password');
    visibilityToggle.setAttribute('aria-pressed', String(shouldShow));
    passwordInput.focus();
  });
}

if (loginForm && formMessage && passwordInput) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    formMessage.classList.remove('is-success');

    if (!loginForm.reportValidity()) {
      formMessage.textContent = 'Enter a valid email address and password to continue.';
      return;
    }

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: document.querySelector('#email').value.trim(), password: passwordInput.value }),
      });
      const result = await response.json();
      if (!response.ok) {
        formMessage.textContent = result.error || 'Unable to sign in.';
        return;
      }
      window.location.href = result.redirect;
    } catch {
      formMessage.textContent = 'Unable to reach the login service. Make sure the server is running.';
    }
  });
}

