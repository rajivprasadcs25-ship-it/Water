(() => {
  const panel = document.querySelector('.welcome-panel');
  const slides = [...document.querySelectorAll('.welcome-slide')];
  const indicators = [...document.querySelectorAll('.welcome-slide-indicator')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer;

  if (!panel || slides.length === 0 || indicators.length === 0) return;

  function showSlide(index) {
    const activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => slide.classList.toggle('is-active', slideIndex === activeIndex));
    indicators.forEach((indicator, slideIndex) => {
      const isActive = slideIndex === activeIndex;
      indicator.classList.toggle('is-active', isActive);
      indicator.setAttribute('aria-pressed', String(isActive));
    });
  }

  function stopSlideshow() {
    window.clearInterval(timer);
    timer = undefined;
  }

  function startSlideshow() {
    stopSlideshow();
    if (reducedMotion.matches || document.hidden || panel.matches(':hover') || panel.contains(document.activeElement)) return;
    timer = window.setInterval(() => {
      const activeIndex = slides.findIndex((slide) => slide.classList.contains('is-active'));
      showSlide(activeIndex + 1);
    }, 5000);
  }

  indicators.forEach((indicator) => {
    indicator.addEventListener('click', () => {
      showSlide(Number(indicator.dataset.slideTo));
      startSlideshow();
    });
  });

  panel.addEventListener('mouseenter', stopSlideshow);
  panel.addEventListener('mouseleave', startSlideshow);
  panel.addEventListener('focusin', stopSlideshow);
  panel.addEventListener('focusout', (event) => {
    if (!panel.contains(event.relatedTarget)) startSlideshow();
  });
  document.addEventListener('visibilitychange', startSlideshow);
  reducedMotion.addEventListener('change', startSlideshow);
  startSlideshow();
})();
