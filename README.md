# Theodic Website

Static corporate website for [Theodic](https://github.com/Hcrab/theodic-website), synchronized with the latest Theodic SME AIOS platform architecture (personal super-agent workspace, editable `MEMORY.md`, 8 enterprise IM channels, Office/PDF suite, Tauri 2 desktop CUA harness, 51-table PostgreSQL Forced RLS, pure `httpx` FinOps routing, Three-Tier pricing, and turnkey on-premise localization).

Zero build step required — pure HTML, CSS, vanilla JS (`EN / 繁體中文 / 简体中文`), high-resolution PNG brand lockups, and Markdown mirrors (`index.md`, `index.zh-HK.md`, `index.zh-CN.md`, `llms.txt`).

## Local Preview & Validation

```bash
# Serve locally on loopback
python3 -m http.server 8777 --bind 127.0.0.1

# Validate HTML <-> Markdown parity & 100% trilingual i18n dictionary coverage
python3 scripts/check_content.py
```

Open `http://127.0.0.1:8777/` (append `?lang=zh-HK` or `?lang=zh-CN` or switch via header controls).

## Structure

- `index.html` — Semantic landing page with mobile/tablet `popover` drawer, trilingual switcher, full-bleed architectural harbour-arch hero (pinned on wide screens while the obsidian Overview vault rises over it with CTAs, trust bar, and the 3-card porcelain triptych), 3-pillar architecture, 5-stage interactive pipeline, safety boundary, 2x2 governance grid, balanced permissions matrix, verified outcomes, pricing tiers + on-premise hardware matrix, HKUST team, and contact CTA.
- `assets/css/styles.css` — Warm Museum Alabaster (`#FAF8F5`), Linen (`#F3EFE9`), hero travertine Stone (`#F2EBE3`), Obsidian (`#111110`), Carbon Ink (`#171717`), and Deep Ink Cobalt (`#1B4F9C` / `#11346A` on stone / `#6EA3F2`) tokens; fluid `rem` typography with per-locale (`:lang(zh)`) hero display sizing derived from the photo geometry; individual transform 3D hover tilt; fixed header that switches between frosted alabaster and obsidian glass; WCAG 2.2.2 motion pause controls; responsive permissions table cards.
- `assets/js/translations.js` — Plain-text `en`, `zh-HK`, and `zh-CN` dictionary (rendered exclusively via `textContent` and explicit ARIA attributes).
- `assets/js/liquid-glass-engine.js` — Zero-dependency single-context WebGL2 port of [`bilalgursen/liquid-glass`](https://github.com/bilalgursen/liquid-glass): real-DOM-glyph refracting `GlassLens` tracks (top nav, `EN / 繁 / 简` switcher, 5-stage pipeline with press-hold drag), velocity-coupled `#panel-4` optical lens, `GlassButton` gel `PULL` stretch & `COHESION` sibling bridges with smooth locale width-morph springs, signature `#contact` `GlassActionButton` metaball droplet merge, radial-bend frosted `GlassCard` surfaces (`.cta__inner` & `.outcomes .metric`), Architectural Edition Refocus trilingual choreography (3-tier Display line-aperture masks, optical rack-focus text, crisp controls, localized canvas crossfades, scroll-anchor preservation, and Hero FLIP re-centering), and global `GlassToaster` (`webgl2Contexts === 1`, `activeLoops === 0` at idle).
- `assets/js/main.js` — IntersectionObserver nav sentinel, popover drawer sync, `#top` scroll-to-origin, marquee/pipeline pause toggles, CSS anchor-positioned tab logic, scroll reveals, count-ups, and trilingual switching with `sweepLanguage`.
- `assets/js/optical-motion.js` — Shares `window.__THEODIC_GL__`'s single WebGL2 context for the fluted privacy glass curtain alongside 7×7 color loupe, 3-plane depth cards, Bézier connectors, magnetic dot fields, and the hero scene (damped scroll scrub, pointer depth parallax, header theme), all hibernating to zero active rAF loops when idle (`window.__THEODIC_MOTION__`).
- `assets/img/` — 3x Lanczos `theodic-logo-{dark,light}.png` (`2157x345`), `theodic-mark-{dark,light}.png` (`675x345`), `og-card.png` (`1200x630`), and icons.
- `index.md`, `index.zh-HK.md`, `index.zh-CN.md`, `llms.txt`, `sitemap.xml`, `robots.txt` — Crawl & AI-assistant plain-text mirrors.
- `scripts/check_content.py` — Parity and trilingual key verifier.

## Pre-launch Checklist

- Replace `hello@theodic.com` once the production domain inbox is active.
- Set `<link rel="canonical">` and update `og:image` / `sitemap.xml` URLs to the bound production domain (e.g. Cloudflare Tunnel on AliCloud HK ECS or Cloudflare Pages).
- If full Mainland China low-latency access without Cloudflare proxy is needed, consider self-hosting Google Fonts woff2 subsets under `assets/fonts/`.
