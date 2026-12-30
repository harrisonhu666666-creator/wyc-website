# WYC Capital — website

WYC Capital is a quantitative fund that trades volatility. This repo is its public website.

## What exists
- **Home page** (`index.html`, `style.css`, `weave.js`): one centred logo, three links (Contact, Investor Portal, Privacy), copyright. Contact opens an email to harrisonh@wyccapital.com. Layout follows dragoneer.com: quiet, nothing else on the page.
- **Investor Portal** (`investor-portal/`): sign-in, Forgot password and set-password (opened from invite and reset links) are a calm still linear gradient in the site colours, with a still logo and Day/Night switch; no texture or glitch. Signed in, an investor gets the dashboard and the admin gets the admin page. Sign-in lasts for the browser tab. Logic in `app.js`; connection settings in `config.js`. If `config.js` is ever emptied, the portal closes and says online access is not open yet.
- **Investor dashboard** (`investor-portal/account/`): five tabs. Overview: what the account is worth, the chart over time, the live ETH market, gain, this week, which funds, what can be taken out, the monthly note and what happens next. Performance: monthly returns next to ETH. Strategy: what the funds do. Account: status, profit split, money in and out. Documents: only their own, by 60-second private links. Statements and agreements are switched off for every investor by `WYC_SHOW` in `config.js`; with both off there is no Documents tab. Nothing stored is deleted, and the stored terms still feed lock-up and notice. `dashboard.js` draws the page, `calc.js` holds every sum (tests: `node --test tests/`).
  - **Return** leaves out the effect of money added or taken out (time-weighted), so a deposit never looks like profit. Money added counts from the day it arrives, money taken out until the day it leaves. If most of the money was there only briefly, the return is worked out on the most money there was. A month gets a return only if it has a recorded value within 4 days of both its start and its end (the first deposit counts). Any other stretch is its own row with its two dates, and is left out of month counts, the monthly bars and the ETH averages. The worst fall is measured between every two recorded values, so a fall inside a month counts. ETH is compared over the same recorded days, using Binance daily closes. Every visitor asks Binance for the same fixed dates, so the request says nothing about the investor.
  - The chart plots recorded values only, joined by a smooth line that never goes past them. Deposits and withdrawals are labelled steps. A small dot marks each time the investor was reported to: the first deposit, the last recorded value of each month and the latest value. Hovering, tapping and the arrow keys step between those dots. In the Account view the axis starts just below the lowest value and always shows its labels; ETH and Money in have wider axes. The value tag stays beside its dot and keeps clear of the line where there is room.
  - "Updated every week" is shown only while that is true; otherwise the page shows the date of the last value.
  - A missing day is left out, never filled in. Account values never come from market prices.
  - The ETH market panel (`market.js`) and the price in the header share one Binance price, loaded in the visitor's browser every 5 seconds. Candles reload every minute, and nothing loads while the page is hidden. If the price is over 20 seconds old, both are hidden. The panel never sees the account, and the account chart never sees the panel.
  - Fund wording and terms are never in this repo. The page reads them from Supabase after sign-in. Any wording with [brackets] is unfinished and stays hidden from investors.
- **Admin page** (`investor-portal/admin/`), in the calm portal look, with six tools:
  - Account values: a box to drop the weekly spreadsheet into (.xlsx or .csv). It shows each new value next to the last one. A change over 10%, a value that seems to leave out money moved since the last one, a value that would replace a saved one, or an out-of-order date must be ticked before it is saved. Names, dates or amounts it can't read are listed and never saved. So are two different values for the same person, fund and day. If a file has more than one sheet with values, the admin picks which one to read. If it mixes Excel dates and typed dates, nothing is ticked. A date that can be read two ways, such as 07/12/2026, is shown in words and starts unticked. The file is read in the browser and not uploaded; only the values are saved, all together or not at all. It takes any number of dates per investor. `admin/columns.js` is the only place that knows the spreadsheet's columns; `admin/checks.js` decides what may be saved. One value can also be corrected by hand.
  - Money in and out: deposits (unlock date filled in from the investor's terms) and withdrawals, with checks for locked money and double entries. If the connection drops during a save, pressing Save again can't enter it twice.
  - Investors: invite, make a new-password link, edit terms, and view any investor's page as they see it.
  - Correct a mistake: change or delete a deposit, withdrawal or older value.
  - Wording: funds, monthly note and Strategy tab. It says which lines investors cannot see yet.
  - Documents: upload a statement or agreement for one investor, list and delete. It says so while they are hidden from investors.
- **Investor login service**: Supabase (free tier), outside this repo. `supabase/schema.sql` sets up the tables (`profiles`, `documents`), the private `statements` file bucket and the Row Level Security rules: an investor reads only their own rows and files, the admin reads and writes all, signed-out visitors read nothing. `supabase/dashboard.sql` (run after it) adds funds, wording, money in and out, account values and each investor's terms, under the same rules. `supabase/make-admin.sql` makes the admin. `supabase/functions/invite-investor/` is the Edge Function that creates investor accounts; only the admin can call it, and the secret key stays in Supabase.
- **Privacy Policy** (`privacy/`): preliminary website privacy policy (not yet reviewed by a lawyer), in the Investor Portal's calm look. Structure follows the short website policies of top quant firms (e.g. Renaissance): collection, use, sharing, cookies (none), investors, transfers, security, retention, rights, children, links, changes, contact. Original wording that matches how this site actually works.
- **Logo**: the real WYC logo (`assets/wyc-logo-source.jpg`), traced into a two-colour mask (`assets/logo-mask.js`: purple mark, black words) so the code can redraw it as texture.

- **Search and sharing**: title "WYC Capital | Quantitative Volatility Fund", description, canonical, share card (`assets/og-image.png`) for links in iMessage, LinkedIn, X; Organization schema; favicon and phone icon; `robots.txt` (portal hidden from search), `sitemap.xml`, and a quiet 404 page.

## Look
- **Background**: only a rich colour gradient with soft film grain, in both themes (day: white, violet, pink, periwinkle; night: deep violet, indigo, magenta). No threads, dots or other pattern.
- **The logo** is woven (same technique as the Duijie globe): thin text glyphs `· - ~ = ≈ ≡` on a fine, compact grid tilted up-right, light threads over a darker groove, slowly undulating. Day: purple mark, black words woven from black threads. Night: purple mark, white words woven from white threads. The word threads run slightly past the letter edges, so the letters look built from the weave.
- **Glitch (hacker style), on the logo only**: on every page load the logo decodes from random characters into the woven logo, with sliced bands and a cyan/magenta colour split (about 1.5 s). Nothing around the logo moves. After that, a short glitch burst every 8–16 s, and one when switching Day/Night.
- **Hover**: a tiny spot (about 20 px) follows the pointer over the logo; the threads under it lift and brighten slightly. Nothing else.
- **Theme by time of day** (visitor's local time): light 7:00–18:59, dark otherwise. A small **Day / Night** switch (top-right, under the local time) lets visitors pick; the pick lasts for that visit, and the next visit follows the clock again. `?theme=light` / `?theme=dark` forces one for checking.
- Phones: the logo stacks (mark above words). Reduced-motion users get one still frame.
- Everything is drawn in code (canvas), no images besides the logo mask, no libraries.

- **Signed-in dashboard**: a glass header (vertical ribbed glass in violet and pink, drifting slowly) above plain cards, with its own Day and Night colours. Curved chart lines, and every click glides. No shine, glints or glow. Reduced-motion users get still pages. This is the one place in the portal with texture.

## Decisions (founder)
- An investor sees only their own return: never another investor's, never a fund-wide figure.
- Account values come from the spreadsheet Harrison already updates each week. He drops it into the admin page; nobody types values one by one.
- Profit on a locked deposit is locked too: "Available to request" shows nothing from a deposit, or its profit, until that deposit unlocks. With several deposits in one fund, each one's share is what it has grown to since its own date. Money taken out comes from unlocked deposits first. If money moved on a day with no recorded value, the split can't be known exactly, so the page shows an estimate, which leans low but can be a little too high. The admin page asks for a value on every day money moves, which makes it exact.
- WYC's share of profit is taken only when an investor withdraws at the end, so there is no "Paid to WYC" entry.
- Values, gains and returns are shown before WYC's share of profit, and the page says so beside each one.
- No shine of any kind: no foil, sheen, light sweeps, glints or glow.
- Mouse effect stays tiny and quiet; no ripples or colour changes.
- The glitch touches only the logo, never a box or area around it.
- Only the logo is woven; the rest of the page stays a clean gradient.
- Night mode: logo words are white.
- Glitch: on every load, plus a short burst every 8–16 s and on Day/Night switch.
- Theme defaults to the visitor's local time; they can switch, and the next visit follows their clock again.
- Investor accounts: Harrison Hu is the admin; each investor sees only their own account. Login runs on Supabase's free tier, invite-only (no public sign-ups).
- Sign-in field is labelled "Email": Supabase signs investors in with their email address.
- The Supabase project `wyc-portal` URL and publishable key are public in `investor-portal/config.js`.
- No email-sending service: Harrison sends invite and new-password links himself from harrisonh@wyccapital.com. The admin page hands him the link ("give me the link" is ticked by default).
- Supabase region is East US (Ohio), so investor data is stored in the United States.
- Supabase free tier: the project pauses after about 7 days with no use (signing in wakes it up), and there are no automatic backups.
- The sign-in code (supabase-js 2.120.0) is served from our own site, in `investor-portal/vendor/`, so no outside company sees visitors when it loads. The pages check it against its official hash. Its licence sits next to it.
- Privacy: the policy says that the account page loads ETH prices from Binance, which can see the visitor's IP address.
- Privacy: publish a preliminary policy now, written in the style of top quant firms' policies.

## Hosting
- Live at wycpartner.com (www redirects), hosted free on GitHub Pages from the public repo `harrisonhu666666-creator/wyc-website`. Every push to `main` deploys; only the site files are served.
- Founder decision: the code repo stays public (free). It must never hold anything private.
- Investor accounts and data never go in this repo or the website code; they live only in the Supabase project. The only Supabase values in the code are the project URL and the public (publishable/anon) key, which are safe to publish because the database rules decide what each person sees. The secret (service role) key is never in the repo.
- DNS at GoDaddy: four A records `@` → GitHub Pages IPs, CNAME `www` → `harrisonhu666666-creator.github.io`. A TXT record `_github-pages-challenge-harrisonhu666666-creator` proves to GitHub that we own the domain. Keep it, or GitHub can drop the domain.

## Run locally
`python3 -m http.server 4317` in this folder, then open http://127.0.0.1:4317 (or open `index.html` directly).

Preview the dashboard with made-up investors: http://127.0.0.1:4317/investor-portal/account/?demo=a (letters a to g are different cases). It works only on this computer: `preview/` is never deployed. `?demo=off` leaves it.

Plan and to-dos: `docs/WYC · Plan · Build.md`.
