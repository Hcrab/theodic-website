# Theodic website

A static, single-page website. No build step and no dependencies: open `index.html` in a browser, or upload the whole folder to any static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages).

## Files

```
index.html            The website
index.md              Plain-text (Markdown) copy of all website text, for AI assistants and search tools
llms.txt              Short summary that points AI tools to index.md (llmstxt.org convention)
robots.txt            Crawler rules (everything allowed)
.nojekyll             Tells GitHub Pages to serve files as-is
assets/css/styles.css All styles; colors, fonts and spacing are set at the top
assets/js/main.js     Scroll reveals, number count-ups and the five-stage tabs
assets/img/           Logo (dark and light versions), favicons, original logo file
scripts/check_content.py  Checks that index.md contains all text from index.html
```

## Editing text

1. Change the text in `index.html`.
2. Make the same change in `index.md`.
3. Run `python scripts/check_content.py`. It lists any text that is on the website but missing from `index.md`.

Text inside product illustrations (the purchase order, review table and small UI mock-ups) is marked `data-md="skip"` and is not copied into `index.md`.

## Changing the look

All colors, fonts and spacing live in the "Design tokens" block at the top of `assets/css/styles.css`. The palette comes from the logo: ink `#111111` on paper `#FDF8F4`, with beige `#F3EADF` for alternating sections.

The CSS is grouped in page order and uses `block__element--modifier` class names (for example `hero__title`, `btn--light`), so each class belongs to one section.

## Motion

- The hero intro is pure CSS and plays on load.
- Other sections fade in on scroll. Add `data-reveal` to an element to animate it; add `data-stagger` to its parent to reveal siblings one after another.
- Numbers with `data-count` (and optional `data-from`) count up when they appear.
- Visitors with "reduce motion" turned on see the final state with no animation.

## Before launch

- Replace the placeholder email `hello@theodic.com` (in `index.html`, `index.md` and `llms.txt`).
- Once the domain is known, add `<link rel="canonical">`, an `og:url`, an `og:image` and a `sitemap.xml`.
- Fonts load from Google Fonts. To self-host them, download the files into `assets/fonts/` and replace the Google Fonts link.
