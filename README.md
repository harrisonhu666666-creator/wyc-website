# WYC Capital — website

WYC Capital is a quantitative fund that trades volatility. This repo is its public website.

## What exists
- **Home page** (`index.html`, `style.css`, `weave.js`): one centred logo, three links (Contact, Investor Portal, Privacy), copyright. Contact opens an email to harrisonh@wyccapital.com. Layout follows dragoneer.com: quiet, nothing else on the page.
- **Logo**: the real WYC logo (`assets/wyc-logo-source.jpg`), traced into a two-colour mask (`assets/logo-mask.js`: purple mark, black words) so the code can redraw it as texture.

## Look
- **Woven-thread texture** (same technique as the Duijie globe): the screen is a fabric of thin text glyphs `· - ~ = ≈ ≡` in rows tilted up-right. Outside the logo the threads are faint and slowly undulate like a volatility surface. Film grain and a faint dot grid on top. No glow.
- **The logo** has its own finer, compact thread grid (like the globe): light threads over a darker groove, a colour gradient across, a slow iridescent sheen, tiny glints. Same treatment in light and dark.
- **Glitch (hacker style)**: on every page load the logo decodes from random characters into the woven logo, with sliced bands, a cyan/magenta colour split and scan lines (about 1.5 s). After that, a short glitch burst every 8–16 s, and one when switching Day/Night.
- **Hover**: a tiny spot (about 20 px) follows the pointer; the threads under it lift and brighten slightly. Nothing else.
- **A light band** sweeps across the logo every 9 seconds.
- **Theme by time of day** (visitor's local time): light 7:00–18:59 (lavender gradient, purple mark, black text), dark otherwise (near-black with glowing purple). A small **Day / Night** switch (top-right, under the local time) lets visitors pick; the pick lasts for that visit, and the next visit follows the clock again. `?theme=light` / `?theme=dark` forces one for checking.
- Phones: the logo stacks (mark above words). Reduced-motion users get one still frame.
- Everything is drawn in code (canvas), no images besides the logo mask, no libraries.

## Run locally
`python3 -m http.server 4317` in this folder, then open http://127.0.0.1:4317 (or open `index.html` directly).

Plan and to-dos: `docs/WYC · Plan · Build.md`.
