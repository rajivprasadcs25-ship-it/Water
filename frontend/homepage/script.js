const menuToggle = document.querySelector('.menu-toggle');
const mainNav = document.querySelector('.main-nav');
const toast = document.querySelector('.toast');
const hero = document.querySelector('.hero');
const heroSlides = [...document.querySelectorAll('.hero-slide')];
const slideIndicators = [...document.querySelectorAll('.hero-slide-indicator')];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let toastTimer;
let slideshowTimer;
let slideRequest = 0;
const slideImageLoads = new Map();

if (heroSlides.length) {
  function loadSlideImage(index) {
    const slide = heroSlides[index];
    if (index === 0 || !slide || slide.style.backgroundImage) return Promise.resolve(true);
    if (slideImageLoads.has(index)) return slideImageLoads.get(index);
    const imageUrl = slide.dataset.background;
    const load = new Promise((resolve) => {
      const image = new Image();
      image.onload = () => {
        slide.style.backgroundImage = `url("${imageUrl}")`;
        resolve(true);
      };
      image.onerror = () => resolve(false);
      image.src = imageUrl;
    });
    slideImageLoads.set(index, load);
    return load;
  }

  async function showSlide(index) {
    const activeIndex = (index + heroSlides.length) % heroSlides.length;
    const requestId = ++slideRequest;
    if (!await loadSlideImage(activeIndex) || requestId !== slideRequest) return;
    heroSlides.forEach((slide, slideIndex) => slide.classList.toggle('is-active', slideIndex === activeIndex));
    slideIndicators.forEach((indicator, slideIndex) => {
      const isActive = slideIndex === activeIndex;
      indicator.classList.toggle('is-active', isActive);
      indicator.setAttribute('aria-pressed', String(isActive));
    });
  }

  function stopSlideshow() {
    window.clearInterval(slideshowTimer);
    slideshowTimer = undefined;
  }

  function startSlideshow() {
    stopSlideshow();
    if (reducedMotion.matches || document.hidden || !hero || hero.matches(':hover') || hero.contains(document.activeElement)) return;
    slideshowTimer = window.setInterval(() => {
      const activeIndex = heroSlides.findIndex((slide) => slide.classList.contains('is-active'));
      showSlide(activeIndex + 1);
    }, 5000);
  }

  slideIndicators.forEach((indicator) => {
    indicator.addEventListener('click', () => {
      showSlide(Number(indicator.dataset.slideTo));
      startSlideshow();
    });
  });

  if (hero) {
    hero.addEventListener('mouseenter', stopSlideshow);
    hero.addEventListener('mouseleave', startSlideshow);
    hero.addEventListener('focusin', stopSlideshow);
    hero.addEventListener('focusout', (event) => {
      if (!hero.contains(event.relatedTarget)) startSlideshow();
    });
  }

  document.addEventListener('visibilitychange', startSlideshow);
  reducedMotion.addEventListener('change', startSlideshow);
  startSlideshow();
}

if (menuToggle && mainNav) {
  function closeMenu() {
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open navigation');
    mainNav.classList.remove('is-open');
  }

  menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Open navigation' : 'Close navigation');
    mainNav.classList.toggle('is-open', !isOpen);
  });

  mainNav.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
}

const loginProfileButton = document.querySelector('.login-profile-button');
if (loginProfileButton) {
  loginProfileButton.addEventListener('pointerenter', () => loginProfileButton.classList.add('is-animated'));
  loginProfileButton.addEventListener('pointerleave', () => loginProfileButton.classList.remove('is-animated'));
  loginProfileButton.addEventListener('focus', () => loginProfileButton.classList.add('is-animated'));
  loginProfileButton.addEventListener('blur', () => loginProfileButton.classList.remove('is-animated'));
}

document.querySelectorAll('.resource-link').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (!toast) return;
    event.preventDefault();
    toast.textContent = 'Resource library is ready to connect to your content.';
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
  });
});
