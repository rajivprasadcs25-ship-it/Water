const signupForm = document.querySelector('#signup-form');
const passwordInput = document.querySelector('#password');
const confirmPasswordInput = document.querySelector('#confirm-password');
const passwordStrengthMeter = document.querySelector('#password-strength-meter');
const passwordStrengthStatus = document.querySelector('#password-strength-status');
const passwordStrengthSteps = [...document.querySelectorAll('[data-strength-step]')];
const phoneInput = document.querySelector('#phone');
const phoneE164Input = document.querySelector('#phone-e164');
const formMessage = document.querySelector('#form-message');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');

if (systemTheme) {
  systemTheme.addEventListener('change', () => {
    document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light';
  });
}

if (signupForm && passwordInput && confirmPasswordInput && passwordStrengthMeter
  && passwordStrengthStatus && phoneInput && phoneE164Input && formMessage) {
  const phoneCountryPicker = window.intlTelInput(phoneInput, {
    initialCountry: 'in',
    separateDialCode: true,
    countrySearch: true,
    formatAsYouType: false,
    formatOnDisplay: false,
    loadUtils: () => import('https://cdn.jsdelivr.net/npm/intl-tel-input@25.10.1/build/js/utils.js'),
  });

  document.querySelectorAll('[data-password-target]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const input = document.getElementById(toggle.dataset.passwordTarget);
      if (!input) return;
      const shouldShow = input.type === 'password';
      input.type = shouldShow ? 'text' : 'password';
      toggle.setAttribute('aria-label', shouldShow ? 'Hide password' : 'Show password');
      toggle.setAttribute('aria-pressed', String(shouldShow));
      input.focus();
    });
  });

  function updatePasswordStrength() {
    const password = passwordInput.value;
    const requirements = {
      length: [...password].length >= 8,
      letter: /\p{L}/u.test(password),
      number: /\p{N}/u.test(password),
      symbol: /[\p{P}\p{S}]/u.test(password),
    };
    const score = Object.values(requirements).filter(Boolean).length;
    const strength = password.length === 0 ? 'empty' : ['weak', 'fair', 'good', 'strong'][score - 1];
    const strengthLabel = strength === 'empty' ? 'Not entered' : strength[0].toUpperCase() + strength.slice(1);

    passwordStrengthMeter.dataset.strength = strength;
    passwordStrengthMeter.setAttribute('aria-valuenow', String(score));
    passwordStrengthMeter.setAttribute('aria-valuetext', `${score} of 4 requirements met. ${strengthLabel}.`);
    passwordStrengthStatus.textContent = `Password strength: ${strengthLabel}`;
    passwordStrengthSteps.forEach((step, index) => step.classList.toggle('is-filled', index < score));
    passwordInput.setCustomValidity(password && score < 4 ? 'Choose a stronger password.' : '');
    return score === 4;
  }

  updatePasswordStrength();

  signupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    formMessage.classList.remove('is-success');
    updatePasswordStrength();
    confirmPasswordInput.setCustomValidity(
      passwordInput.value === confirmPasswordInput.value ? '' : 'Passwords do not match.',
    );

    if (!signupForm.reportValidity()) {
      formMessage.textContent = 'Check the information above and try again.';
      return;
    }

    await phoneCountryPicker.promise;
    if (!phoneCountryPicker.isValidNumber()) {
      phoneInput.setCustomValidity('Enter a valid phone number for the selected country.');
      phoneInput.reportValidity();
      formMessage.textContent = 'Check the phone number and selected country.';
      return;
    }

    phoneInput.setCustomValidity('');
    phoneE164Input.value = phoneCountryPicker.getNumber();
    const submitButton = signupForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    formMessage.textContent = 'Creating account…';
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: document.querySelector('#full-name').value.trim(),
          email: document.querySelector('#email').value.trim().toLowerCase(),
          phone: phoneE164Input.value,
          password: passwordInput.value,
          role: document.querySelector('#account-role').value,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        formMessage.textContent = result.error || 'Unable to create account.';
        return;
      }
      const roleName = result.user.role === 'admin' ? 'Administrator' : 'Staff';
      formMessage.textContent = `${roleName} account created successfully.`;
      formMessage.classList.add('is-success');
      signupForm.reset();
      phoneCountryPicker.setCountry('in');
      phoneE164Input.value = '';
      updatePasswordStrength();
    } catch {
      formMessage.textContent = 'Unable to reach the account service. Make sure the server is running.';
    } finally {
      submitButton.disabled = false;
    }
  });

  passwordInput.addEventListener('input', () => {
    updatePasswordStrength();
    confirmPasswordInput.setCustomValidity('');
  });
  confirmPasswordInput.addEventListener('input', () => confirmPasswordInput.setCustomValidity(''));
  phoneInput.addEventListener('input', () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 15);
    phoneInput.setCustomValidity('');
  });
  phoneInput.addEventListener('countrychange', () => phoneInput.setCustomValidity(''));
}
