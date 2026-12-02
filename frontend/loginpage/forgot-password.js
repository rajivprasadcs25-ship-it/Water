const forgotPasswordForm = document.querySelector('#forgot-password-form');
const otpForm = document.querySelector('#otp-form');
const resetPasswordForm = document.querySelector('#reset-password-form');
const emailInput = document.querySelector('#email');
const otpInput = document.querySelector('#otp-code');
const resendCodeButton = document.querySelector('#resend-code');
const changeEmailButton = document.querySelector('#change-email');
const newPasswordInput = document.querySelector('#new-password');
const confirmPasswordInput = document.querySelector('#confirm-password');
const formMessage = document.querySelector('#form-message');
const formTitle = document.querySelector('#forgot-title');
const formDescription = document.querySelector('.form-heading p');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let submittedEmail = '';

if (systemTheme) {
  systemTheme.addEventListener('change', () => {
    if (document.documentElement.dataset.themePreference === 'system') {
      document.documentElement.dataset.theme = systemTheme.matches ? 'dark' : 'light';
    }
  });
}

function setMessage(message, isSuccess) {
  formMessage.textContent = message;
  formMessage.classList.toggle('is-success', isSuccess);
}

function showStep(step) {
  forgotPasswordForm.hidden = step !== 'email';
  otpForm.hidden = step !== 'otp';
  resetPasswordForm.hidden = step !== 'password';

  if (step === 'otp') {
    formTitle.textContent = 'Check your email';
    formDescription.textContent = `If an account exists for ${submittedEmail}, enter the six-digit code sent to that address.`;
    otpInput.focus();
  } else if (step === 'password') {
    formTitle.textContent = 'Choose a new password';
    formDescription.textContent = 'Your code is verified. Choose a strong password for your account.';
    newPasswordInput.focus();
  } else {
    formTitle.textContent = 'Forgot your password?';
    formDescription.textContent = 'Enter the email address linked to your account and we’ll help you get back in.';
    emailInput.focus();
  }
}

async function postAuthRequest(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The server returned an invalid response. Please try again.');
  }
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

if (forgotPasswordForm && otpForm && resetPasswordForm && emailInput && otpInput
  && resendCodeButton && changeEmailButton && newPasswordInput && confirmPasswordInput
  && formMessage && formTitle && formDescription) {
  const requestCodeButton = forgotPasswordForm.querySelector('button[type="submit"]');

  async function requestCode(button) {
    button.disabled = true;
    try {
      const result = await postAuthRequest('/api/auth/forgot-password', { email: submittedEmail });
      setMessage(result.message, true);
    } catch (error) {
      setMessage(error.message || 'Unable to reach the password recovery service.', false);
    } finally {
      button.disabled = false;
    }
  }

  forgotPasswordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setMessage('', false);

    if (!forgotPasswordForm.reportValidity()) {
      setMessage('Enter a valid email address to continue.', false);
      return;
    }

    submittedEmail = emailInput.value.trim().toLowerCase();
    await requestCode(requestCodeButton);
    if (formMessage.classList.contains('is-success')) showStep('otp');
  });

  otpForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setMessage('', false);
    if (!otpForm.reportValidity()) {
      setMessage('Enter the six-digit code from your email.', false);
      return;
    }

    try {
      await postAuthRequest('/api/auth/verify-reset-otp', { email: submittedEmail, code: otpInput.value });
      showStep('password');
      setMessage('Code verified. You can now set a new password.', true);
    } catch (error) {
      setMessage(error.message || 'Unable to verify the code.', false);
    }
  });

  resendCodeButton.addEventListener('click', () => requestCode(resendCodeButton));
  changeEmailButton.addEventListener('click', () => {
    setMessage('', false);
    showStep('email');
  });

  resetPasswordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setMessage('', false);
    const password = newPasswordInput.value;
    const meetsRequirements = [...password].length >= 8 && /\p{L}/u.test(password)
      && /\p{N}/u.test(password) && /[\p{P}\p{S}]/u.test(password);
    newPasswordInput.setCustomValidity(password && !meetsRequirements
      ? 'Use at least 8 characters, including a letter, number, and symbol.' : '');
    confirmPasswordInput.setCustomValidity(
      password === confirmPasswordInput.value ? '' : 'Passwords do not match.',
    );
    if (!resetPasswordForm.reportValidity()) {
      setMessage('Check the new password and try again.', false);
      return;
    }

    try {
      const result = await postAuthRequest('/api/auth/reset-password', {
        email: submittedEmail,
        code: otpInput.value,
        password,
      });
      setMessage('Password updated. Taking you back to log in…', true);
      resetPasswordForm.hidden = true;
      window.setTimeout(() => { window.location.href = result.redirect; }, 1200);
    } catch (error) {
      setMessage(error.message || 'Unable to reset the password.', false);
    }
  });

  otpInput.addEventListener('input', () => {
    otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6);
    otpInput.setCustomValidity('');
  });
  newPasswordInput.addEventListener('input', () => {
    newPasswordInput.setCustomValidity('');
    confirmPasswordInput.setCustomValidity('');
  });
  confirmPasswordInput.addEventListener('input', () => confirmPasswordInput.setCustomValidity(''));
}
