/* Theodic UI behavior: reading progress, state-aware sticky nav & scrollspy,
   trilingual i18n, mobile drawer, 5-stage pipeline auto-cycle, and scroll reveals. */
(() => {
  const root = document.documentElement;
  root.classList.add('js');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hasObserver = 'IntersectionObserver' in window;
  const dict = window.THEODIC_I18N || {};

  // 1. State-aware sticky header via IntersectionObserver sentinel
  const nav = document.querySelector('[data-nav]');
  const sentinel = document.querySelector('[data-nav-sentinel]');
  if (nav && sentinel && hasObserver) {
    new IntersectionObserver(([entry]) => {
      if (!entry) return;
      const scrolled = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      nav.classList.toggle('is-scrolled', scrolled);
    }, { threshold: 0 }).observe(sentinel);
  }

  // 2. Subtle top reading progress hairline
  const progressBar = document.querySelector('[data-read-progress]');
  if (progressBar && !motionQuery.matches) {
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(updateProgress);
    }, { passive: true });
    updateProgress();
  }

  // 3. Nav scrollspy (highlights current section gently)
  const navLinks = [...document.querySelectorAll('.nav__links a[href^="#"]')];
  if (navLinks.length && hasObserver) {
    const sections = navLinks
      .map((a) => ({ link: a, target: document.querySelector(a.getAttribute('href')) }))
      .filter((item) => item.target);

    const setCurrent = (id) => {
      navLinks.forEach((a) => {
        a.classList.toggle('is-current', a.getAttribute('href') === `#${id}`);
      });
    };

    const spy = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setCurrent(visible[0].target.id);
    }, { rootMargin: '-25% 0px -60% 0px', threshold: 0 });

    sections.forEach(({ target }) => spy.observe(target));
  }

  // 4. Popover mobile/tablet drawer sync
  const drawer = document.getElementById('mobile-nav');
  const burger = document.querySelector('.nav__burger');
  if (drawer && burger) {
    drawer.addEventListener('toggle', (event) => {
      const isOpen = event.newState === 'open';
      burger.setAttribute('aria-expanded', String(isOpen));
    });
    drawer.querySelectorAll('[data-drawer-link]').forEach((link) => {
      link.addEventListener('click', () => {
        if (typeof drawer.hidePopover === 'function') {
          try { drawer.hidePopover(); } catch (_) {}
        }
      });
    });
  }

  // 5. Stagger index setup
  document.querySelectorAll('[data-stagger]').forEach((group) => {
    group.querySelectorAll(':scope > [data-reveal]').forEach((el, i) => {
      el.style.setProperty('--i', String(i));
    });
  });

  // 6. Number count-up & reveal
  const countUp = (el) => {
    const to = Number(el.dataset.count);
    const from = Number(el.dataset.from ?? 0);
    if (motionQuery.matches || Number.isNaN(to)) {
      el.textContent = Number.isNaN(to) ? el.textContent : String(to);
      return;
    }
    const duration = 850;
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
  if (hasObserver && !motionQuery.matches) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach(reveal);
  }

  // 7. Interactive 5-stage pipeline (smooth progress bar, pauses on hover/click)
  const pipeline = document.querySelector('[data-pipeline]');
  if (pipeline) {
    const tablist = pipeline.querySelector('[role="tablist"]');
    const steps = [...pipeline.querySelectorAll('[role="tab"]')];
    const panels = [...pipeline.querySelectorAll('[role="tabpanel"]')];
    const stepMs = parseInt(getComputedStyle(root).getPropertyValue('--step-duration'), 10) || 5200;
    let current = 0;
    let userLocked = false;
    let pointerHover = false;
    let inView = false;
    let timer = null;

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
        const active = i === index;
        panel.classList.toggle('is-active', active);
        panel.setAttribute('aria-hidden', String(!active));
        panel.inert = !active;
      });
      if (tablist && tablist.scrollWidth > tablist.clientWidth) {
        const activeTab = steps[index];
        tablist.scrollTo({
          left: Math.max(0, activeTab.offsetLeft - 16),
          behavior: motionQuery.matches ? 'auto' : 'smooth',
        });
      }
    };

    const stopCycle = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      pipeline.classList.remove('is-auto');
    };

    const startCycle = () => {
      if (motionQuery.matches || userLocked || pointerHover || !inView || timer) return;
      pipeline.classList.add('is-auto');
      timer = setInterval(() => show((current + 1) % steps.length), stepMs);
    };

    const choose = (index, userInitiated = true) => {
      if (userInitiated) {
        userLocked = true;
        stopCycle();
      }
      show(index);
    };

    steps.forEach((step, i) => step.addEventListener('click', () => choose(i, true)));

    pipeline.addEventListener('mouseenter', () => {
      pointerHover = true;
      stopCycle();
    });
    pipeline.addEventListener('mouseleave', () => {
      pointerHover = false;
      startCycle();
    });

    if (tablist) {
      tablist.addEventListener('keydown', (event) => {
        const moves = {
          ArrowRight: (current + 1) % steps.length,
          ArrowLeft: (current - 1 + steps.length) % steps.length,
          Home: 0,
          End: steps.length - 1,
        };
        if (!(event.key in moves)) return;
        event.preventDefault();
        const next = moves[event.key];
        choose(next, true);
        steps[next].focus();
      });
    }

    if (hasObserver) {
      new IntersectionObserver(([entry]) => {
        inView = Boolean(entry && entry.isIntersecting);
        if (inView) startCycle();
        else stopCycle();
      }, { threshold: 0.25 }).observe(pipeline);
    }

    show(0);
  }

  // 8. Safe trilingual switching (EN / 繁 / 简) using textContent only
  const langButtons = [...document.querySelectorAll('[data-lang-btn]')];
  const applyLanguage = (langCode) => {
    const code = dict[langCode] ? langCode : 'en';
    const pack = dict[code];
    if (!pack) return;

    root.lang = code;
    if (pack._meta) {
      document.title = pack._meta.title;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) metaDesc.setAttribute('content', pack._meta.description);
    }

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && typeof pack[key] === 'string') {
        el.textContent = pack[key];
      }
    });

    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      const spec = el.getAttribute('data-i18n-attr') || '';
      spec.split(',').forEach((pair) => {
        const [attr, key] = pair.split(':').map((s) => s.trim());
        if (attr && key && typeof pack[key] === 'string') {
          el.setAttribute(attr, pack[key]);
        }
      });
    });

    const roleMap = [
      ['Clerk / Operator', pack.perm_th_clerk],
      ['Manager', pack.perm_th_mgr],
      ['Admin / Legal', pack.perm_th_admin],
    ];
    document.querySelectorAll('.roles__table tbody tr').forEach((row) => {
      const cells = row.querySelectorAll('td');
      roleMap.forEach((entry, idx) => {
        if (cells[idx] && entry[1]) cells[idx].setAttribute('data-role', entry[1]);
      });
    });

    langButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-lang-btn') === code));
    });

    try { localStorage.setItem('theodic_lang', code); } catch (_) {}
  };

  langButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.getAttribute('data-lang-btn') || 'en';
      applyLanguage(chosen);
    });
  });

  // Initial locale from URL (?lang=zh-HK|zh-CN|en) or saved preference
  const params = new URLSearchParams(window.location.search);
  let initialLang = params.get('lang') || '';
  if (!dict[initialLang]) {
    try {
      const saved = localStorage.getItem('theodic_lang');
      if (saved && dict[saved]) initialLang = saved;
    } catch (_) {}
  }
  applyLanguage(dict[initialLang] ? initialLang : 'en');
})();
