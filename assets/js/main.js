/* Theodic V2 UI behavior: state-aware sticky nav, trilingual i18n, mobile drawer,
   marquee & pipeline pause controls, 3D porcelain tilt, and scroll reveals. */
(() => {
  const root = document.documentElement;
  root.classList.add('js');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  const hasObserver = 'IntersectionObserver' in window;
  const dict = window.THEODIC_I18N || {};

  // 1. State-aware sticky header via IntersectionObserver sentinel (no scroll listener)
  const nav = document.querySelector('[data-nav]');
  const sentinel = document.querySelector('[data-nav-sentinel]');
  if (nav && sentinel && hasObserver) {
    new IntersectionObserver(([entry]) => {
      if (!entry) return;
      const scrolled = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      nav.classList.toggle('is-scrolled', scrolled);
    }, { threshold: 0 }).observe(sentinel);
  }

  // 2. Popover mobile/tablet drawer sync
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

  // 2b. Portal Cover Mode controller: Hero is a dedicated full-screen entrance;
  // sliding the capsule or choosing a navigation section unlocks the scrollable site,
  // while clicking the Theodic brand wordmark (#top) returns to the Hero cover.
  const setNavThemeImmediate = (next, instant = false) => {
    if (!nav) return;
    if (instant) nav.classList.add('is-instant');
    if (nav.getAttribute('data-nav-theme') !== next) {
      nav.setAttribute('data-nav-theme', next);
      window.dispatchEvent(new CustomEvent('theodic:navtheme', { detail: next }));
    }
    if (instant) {
      void nav.offsetWidth;
      requestAnimationFrame(() => nav.classList.remove('is-instant'));
    }
  };

  const revealOverviewImmediate = () => {
    const overview = document.getElementById('overview');
    if (!overview) return;
    overview.querySelectorAll('[data-reveal]').forEach((el) => {
      el.classList.add('is-in');
    });
  };

  const getSiteMode = () => root.getAttribute('data-site-mode') || 'cover';

  const enterSite = (opts = {}) => {
    const targetHash = (opts.hash || '').replace(/^#/, '');
    const wasCover = getSiteMode() !== 'entered';
    root.setAttribute('data-site-mode', 'entered');
    setNavThemeImmediate('dark', Boolean(opts.instant));
    revealOverviewImmediate();

    if (wasCover) {
      window.dispatchEvent(new CustomEvent('theodic:sitemode', { detail: 'entered' }));
    }

    const scrollTarget = () => {
      const prevBehavior = root.style.scrollBehavior;
      if (opts.instant) root.style.scrollBehavior = 'auto';
      if (targetHash && targetHash !== 'overview' && targetHash !== 'main') {
        const sec = document.getElementById(targetHash);
        if (sec) {
          sec.scrollIntoView({ behavior: opts.instant || motionQuery.matches ? 'auto' : 'smooth', block: 'start' });
          if (opts.instant) {
            requestAnimationFrame(() => {
              const prev2 = root.style.scrollBehavior;
              root.style.scrollBehavior = 'auto';
              sec.scrollIntoView({ behavior: 'auto', block: 'start' });
              root.style.scrollBehavior = prev2;
            });
          }
        } else {
          window.scrollTo(0, 0);
        }
      } else {
        window.scrollTo(0, 0);
      }
      if (opts.instant) root.style.scrollBehavior = prevBehavior;
      window.dispatchEvent(new Event('scroll'));
    };

    if (opts.instant) {
      scrollTarget();
    } else {
      requestAnimationFrame(scrollTarget);
    }

    if (opts.updateHash !== false) {
      const nextHash = targetHash && targetHash !== 'overview' && targetHash !== 'main' ? '#' + targetHash : '';
      if (nextHash && window.location.hash !== nextHash) {
        try { history.pushState(null, '', nextHash); } catch (_) {}
      }
    }
  };

  const returnToCover = (opts = {}) => {
    if (drawer && typeof drawer.hidePopover === 'function') {
      try { drawer.hidePopover(); } catch (_) {}
    }
    const prevBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    root.setAttribute('data-site-mode', 'cover');
    window.scrollTo(0, 0);
    root.style.scrollBehavior = prevBehavior;
    setNavThemeImmediate('hero');
    document.querySelectorAll('.nav__links a[aria-current="true"]').forEach((a) => {
      a.removeAttribute('aria-current');
    });
    if (window.TheodicGlass && typeof window.TheodicGlass.resetHeroSlide === 'function') {
      window.TheodicGlass.resetHeroSlide();
    }
    window.dispatchEvent(new CustomEvent('theodic:sitemode', { detail: 'cover' }));
    window.dispatchEvent(new Event('scroll'));
    if (opts.updateHash !== false && window.location.hash) {
      try { history.pushState(null, '', window.location.pathname + window.location.search); } catch (_) {}
    }
  };

  window.TheodicPortal = {
    getMode: getSiteMode,
    enterSite,
    returnToCover,
  };

  // Sync initial deep-link mode cleanly on load
  const bootHash = (window.location.hash || '').replace(/^#/, '');
  if (bootHash && bootHash !== 'top') {
    enterSite({ hash: bootHash, instant: true, updateHash: false });
  } else {
    root.setAttribute('data-site-mode', 'cover');
    setNavThemeImmediate('hero');
  }

  // "#top" brand links return cleanly to the Hero cover portal
  document.querySelectorAll('a[href="#top"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (getSiteMode() !== 'cover') {
        returnToCover();
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
  });

  // Interior hash links enter the site cleanly when clicked from Hero cover mode
  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (!href || href === '#' || href === '#top') return;
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const targetId = href.slice(1);
      if (getSiteMode() === 'cover') {
        event.preventDefault();
        enterSite({ hash: targetId, instant: true });
      }
    });
  });

  window.addEventListener('hashchange', () => {
    const h = (window.location.hash || '').replace(/^#/, '');
    if (h && h !== 'top') {
      if (getSiteMode() !== 'entered') enterSite({ hash: h, instant: true, updateHash: false });
    } else if (getSiteMode() !== 'cover') {
      returnToCover({ updateHash: false });
    }
  });

  // 3. Stagger index setup
  document.querySelectorAll('[data-stagger]').forEach((group) => {
    group.querySelectorAll(':scope > [data-reveal]').forEach((el, i) => {
      el.style.setProperty('--i', String(i));
    });
  });

  // 4. Number count-up & reveal
  const countUp = (el) => {
    const to = Number(el.dataset.count);
    const from = Number(el.dataset.from ?? 0);
    if (motionQuery.matches || Number.isNaN(to)) {
      el.textContent = Number.isNaN(to) ? el.textContent : String(to);
      return;
    }
    const duration = 950;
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

  // 5. Accessible integrations marquee pause/play
  const strip = document.querySelector('[data-strip]');
  const marqueeBtn = document.querySelector('[data-marquee-toggle]');
  let marqueePaused = motionQuery.matches;
  const syncMarqueeBtn = (langPack) => {
    if (!strip || !marqueeBtn) return;
    strip.classList.toggle('is-paused', marqueePaused);
    const labelSpan = marqueeBtn.querySelector('span');
    if (labelSpan && langPack) {
      labelSpan.textContent = marqueePaused ? langPack.resume_btn : langPack.pause_btn;
    }
  };
  if (strip && marqueeBtn) {
    marqueeBtn.addEventListener('click', () => {
      marqueePaused = !marqueePaused;
      const langPack = dict[root.lang] || dict.en;
      syncMarqueeBtn(langPack);
    });
  }

  // 6. Interactive 5-stage pipeline (zero height jump, keyboard + pause control)
  const pipeline = document.querySelector('[data-pipeline]');
  let pipeUserPaused = false;
  let pipeInView = false;
  let pipeTimer = null;
  const pipeToggleBtn = document.querySelector('[data-pipe-toggle]');

  const syncPipeBtn = (langPack) => {
    if (!pipeToggleBtn || !langPack) return;
    const labelSpan = pipeToggleBtn.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = pipeUserPaused ? langPack.resume_auto_btn : langPack.pause_auto_btn;
    }
  };

  if (pipeline) {
    const tablist = pipeline.querySelector('[role="tablist"]');
    const steps = [...pipeline.querySelectorAll('[role="tab"]')];
    const panels = [...pipeline.querySelectorAll('[role="tabpanel"]')];
    const stepMs = parseInt(getComputedStyle(root).getPropertyValue('--step-duration'), 10) || 5200;
    let current = 0;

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
      if (pipeTimer) {
        clearInterval(pipeTimer);
        pipeTimer = null;
      }
      pipeline.classList.remove('is-auto');
    };

    const startCycle = () => {
      if (motionQuery.matches || pipeUserPaused || !pipeInView || pipeTimer) return;
      pipeline.classList.add('is-auto');
      pipeTimer = setInterval(() => show((current + 1) % steps.length), stepMs);
    };

    const choose = (index, userInitiated = true) => {
      if (userInitiated) {
        pipeUserPaused = true;
        stopCycle();
        syncPipeBtn(dict[root.lang] || dict.en);
      }
      show(index);
    };

    steps.forEach((step, i) => step.addEventListener('click', () => choose(i, true)));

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

    if (pipeToggleBtn) {
      pipeToggleBtn.addEventListener('click', () => {
        pipeUserPaused = !pipeUserPaused;
        syncPipeBtn(dict[root.lang] || dict.en);
        if (pipeUserPaused) stopCycle();
        else startCycle();
      });
    }

    if (hasObserver) {
      new IntersectionObserver(([entry]) => {
        pipeInView = Boolean(entry && entry.isIntersecting);
        if (pipeInView) startCycle();
        else stopCycle();
      }, { threshold: 0.25 }).observe(pipeline);
    }

    show(0);
  }

  // 7. 3D card depth physics migrated cleanly to zero-thrash settling rAF in optical-motion.js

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
        const labelSpan = el.querySelector(':scope > .lg-btn__label');
        if (labelSpan) labelSpan.textContent = pack[key];
        else el.textContent = pack[key];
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

    // Update mobile responsive table cell role labels cleanly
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

    syncMarqueeBtn(pack);
    syncPipeBtn(pack);

    try { localStorage.setItem('theodic_lang', code); } catch (_) {}
    window.dispatchEvent(new CustomEvent('theodic:langchange', { detail: code }));
  };

  // Reserve fixed em-based inline slots on right-aligned header controls so switching
  // locales never shifts the language switcher horizontally under the user's pointer.
  const reserveNavSlot = (el, key) => {
    if (!el || !key) return;
    const label =
      el.querySelector(':scope > .lg-btn__label, :scope > span') ||
      (!el.querySelector('canvas, svg') ? el : null);
    if (!label) return;
    const elStyle = getComputedStyle(el);
    const labelStyle = getComputedStyle(label);
    if (elStyle.display === 'none' || labelStyle.display === 'none') {
      el.style.minInlineSize = '';
      return;
    }
    const keep = label.textContent;
    const fs = parseFloat(elStyle.fontSize) || 16;
    el.style.minInlineSize = '';
    let max = 0;
    for (const c of ['en', 'zh-HK', 'zh-CN']) {
      if (dict[c] && typeof dict[c][key] === 'string') {
        label.textContent = dict[c][key];
        max = Math.max(max, el.getBoundingClientRect().width);
      }
    }
    label.textContent = keep;
    if (max > 0) {
      el.style.minInlineSize = (max / fs).toFixed(3) + 'em';
    }
  };

  const reserveNavSlots = () => {
    reserveNavSlot(document.querySelector('.nav__cta-desktop'), 'nav_cta');
    reserveNavSlot(document.querySelector('.nav__burger'), 'menu_btn');
  };

  const getActiveTargetLang = () =>
    (window.TheodicGlass && typeof window.TheodicGlass.getPendingLang === 'function'
      ? window.TheodicGlass.getPendingLang()
      : '') || root.lang;

  langButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.getAttribute('data-lang-btn') || 'en';
      if (chosen === getActiveTargetLang()) return;
      if (window.TheodicGlass && typeof window.TheodicGlass.sweepLanguage === 'function') {
        window.TheodicGlass.sweepLanguage(btn, chosen, () => {
          applyLanguage(chosen);
        });
      } else {
        applyLanguage(chosen);
      }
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
  reserveNavSlots();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(reserveNavSlots);
  }
  ['(max-width: 1120px)', '(max-width: 760px)', '(max-width: 480px)'].forEach((q) => {
    const mq = window.matchMedia(q);
    if (mq && mq.addEventListener) mq.addEventListener('change', reserveNavSlots);
  });
})();
