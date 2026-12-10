# WYC Capital — website

WYC Capital is a quantitative fund that trades volatility. This repo is its public website.

## What exists
- **Home page** (`index.html`, `style.css`, `weave.js`): one centred logo, three links (Contact, Investor Portal, Privacy), copyright. Contact opens an email to harrisonh@wyccapital.com. Layout follows dragoneer.com: quiet, nothing else on the page.
- **Logo**: the real WYC logo (`assets/wyc-logo-source.jpg`), traced into a two-colour mask (`assets/logo-mask.js`: purple mark, black words) so the code can redraw it as texture.

## Look
- **Woven-thread texture** (same technique as the Duijie globe): the screen is a fabric of thin text glyphs `· - ~ = ≈ ≡` in rows tilted up-right. Inside the logo the threads are bright; outside they are faint and slowly undulate like a volatility surface. Glow layer, film grain and a faint dot grid on top.
- **Hover**: the threads under the pointer lift and bend like scales (a soft lens), take an iridescent pink/lavender/ice sheen, leave a slow-fading trail and send out ripples. A click sends a bigger ripple. With no pointer, a small ripple starts from the logo every few seconds.
- **A light band** sweeps across the logo every 8 seconds.
- **Theme by time of day** (visitor's local time): light 7:00–18:59 (lavender gradient, purple mark, black text), dark otherwise (near-black with glowing purple). `?theme=light` / `?theme=dark` forces one for checking.
- Phones: the logo stacks (mark above words). Reduced-motion users get one still frame.
- Everything is drawn in code (canvas), no images besides the logo mask, no libraries.

## Run locally
`python3 -m http.server 4317` in this folder, then open http://127.0.0.1:4317 (or open `index.html` directly).

Plan and to-dos: `docs/WYC · Plan · Build.md`.
