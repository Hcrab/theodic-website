/* Theodic website behaviour: nav shadow, scroll reveals, number count-ups and the five-stage tabs. */
(() => {
  const root = document.documentElement;
  root.classList.add('js');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasObserver = 'IntersectionObserver' in window;

  // Nav gains a shadow once the page scrolls.
  const nav = document.querySelector('[data-nav]');
  if (nav) {
    const update = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  // Children of a [data-stagger] group reveal one after another.
  document.querySelectorAll('[data-stagger]').forEach((group) => {
    group.querySelectorAll(':scope > [data-reveal]').forEach((el, i) => el.style.setProperty('--i', i));
  });

  // Count numbers from data-from (default 0) to data-count.
  const countUp = (el) => {
    const to = Number(el.dataset.count);
    const from = Number(el.dataset.from ?? 0);
    if (reduceMotion || Number.isNaN(to)) { el.textContent = String(to); return; }
    const duration = 1200;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(from + (to - from) * eased));
      if (t < 1) requestAnimationFrame(tick);
    };
    el.textContent = String(from);
    requestAnimationFrame(tick);
  };

  const reveal = (el) => {
    el.classList.add('is-in');
    el.querySelectorAll('[data-count]').forEach(countUp);
  };

  const revealTargets = document.querySelectorAll('[data-reveal]');
  if (hasObserver) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach(reveal);
  }

  // Five-stage tabs: auto-advance while visible, stop for good once the visitor picks a stage.
  const pipeline = document.querySelector('[data-pipeline]');
  if (pipeline) {
    const tablist = pipeline.querySelector('[role="tablist"]');
    const steps = [...pipeline.querySelectorAll('[role="tab"]')];
    const panels = [...pipeline.querySelectorAll('[role="tabpanel"]')];
    const stepMs = parseInt(getComputedStyle(root).getPropertyValue('--step-duration'), 10) || 5200;
    let current = 0;
    let timer = null;
    let userChose = false;

    const show = (index) => {
      current = index;
      steps.forEach((step, i) => {
        const active = i === index;
        step.classList.toggle('is-active', active);
        step.classList.toggle('is-done', i < index);
        step.setAttribute('aria-selected', String(active));
        step.tabIndex = active ? 0 : -1;
      });
      panels.forEach((panel, i) => {
        panel.classList.toggle('is-active', i === index);
        panel.hidden = i !== index;
      });
      // On narrow screens the tab row scrolls sideways; keep the active tab in view
      // without moving the page vertically.
      if (tablist.scrollWidth > tablist.clientWidth) {
        tablist.scrollTo({ left: steps[index].offsetLeft - 16, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    };

    const stop = () => {
      clearInterval(timer);
      timer = null;
      pipeline.classList.remove('is-auto');
    };
    const start = () => {
      if (reduceMotion || userChose || timer) return;
      pipeline.classList.add('is-auto');
      show(current);
      timer = setInterval(() => show((current + 1) % steps.length), stepMs);
    };
    const choose = (index) => {
      userChose = true;
      stop();
      show(index);
    };

    steps.forEach((step, i) => step.addEventListener('click', () => choose(i)));
    tablist.addEventListener('keydown', (event) => {
      const keys = { ArrowRight: 1, ArrowLeft: -1 };
      if (!(event.key in keys)) return;
      event.preventDefault();
      const next = (current + keys[event.key] + steps.length) % steps.length;
      choose(next);
      steps[next].focus();
    });

    if (hasObserver) {
      new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), { threshold: 0.35 }).observe(pipeline);
    }
    show(0);
  }
})();
