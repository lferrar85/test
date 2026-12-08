# Watts — Skip Hire & Scrap Metal, Leicester

Vite site with [Lenis](https://github.com/darkroomengineering/lenis) smooth scroll, a video hero, and a Netlify function for the enquiry form. Skip pictures are rendered from [three.js](https://threejs.org) models.

```sh
npm install
npm run dev      # http://localhost:5173 (the enquiry form needs `netlify dev` or a deploy to send)
npm run build    # production build in dist/
```

## How it's put together

- `src/three/` holds the 3D models: the Watts skip (`skip.js`), the waste that fills it (`waste.js`), the skip-loader lorry (`lorry.js`), and the logo, livery and materials (`materials.js`).
- `src/hero.js` is an earlier live 3D hero, kept for reference; the site now uses the video in `public/media/`.
- The skip pictures in `public/media/skips/` are rendered from the same models. To change a skip or add a waste type, edit the models, then with `npm run dev` running:

  ```sh
  node tools/render-assets.mjs   # writes tools/out/*.png
  ```

  and convert to webp into `public/media/skips/` (see the commit history for the crop script).

## Pages

`/`, `/skips`, `/skips/<waste type>`, `/skips/<waste type>/<size>` and `/privacy`.
The catalogue in `src/data.js` is the single source of truth for waste types,
sizes and which sizes go with which waste. `allRoutes()` lists every page.

## Checks

```sh
npm test         # unit tests: validation rules, the enquiry function, search files, page titles
npm run build
npm run e2e      # browser checks at 375, 390, 768 and 1440px against the built site
npm run check    # all three
```

`npm run e2e` needs a Chromium for Playwright (`npx playwright install chromium`),
or set `CHROMIUM_PATH` to one that is already installed. It runs the real enquiry
function against a local stand-in for Netlify Forms, so nothing is sent anywhere.

## Enquiry form

The default build is a **design preview**: the callback form can be tried, but it
shows "Enquiries are switched off", sends nothing, and the Netlify form is not
registered. Build with `ENQUIRIES=live npm run build` (or set `ENQUIRIES=live`
in Netlify) to turn enquiries on. `npm run e2e` checks whichever build is in `dist/`.

With enquiries on:


1. The drawer posts JSON to `/api/enquiry` (`netlify/functions/enquiry.mjs`).
2. The function checks the origin, a honeypot field and a minimum fill time,
   validates every field with the same rules as the browser (`src/enquiry.js`),
   and rejects waste/size combinations that are not in the catalogue.
3. An accepted enquiry is submitted to the Netlify form `skip-enquiry`. Netlify
   stores it and sends whatever notifications are set up for that form.
4. The page shows "Request received" only when the function answers `ok: true`.
   On any failure the visitor's details stay in the form.

The static `<form name="skip-enquiry" data-netlify="true">` in `index.html` is
what makes Netlify register the form at deploy time. Its field names must match
the ones the function sends; `test/site.test.mjs` checks this.

**Setup still needed in Netlify (not done from this repository):**

- Forms, "Enable form detection", if it is not already on, then redeploy.
- Forms, `skip-enquiry`, Form notifications, add an email notification to the
  inbox Louis confirms. **The recipient lives here, not in the code.**
- Send one authorised test from the deployed site and confirm it (a) appears
  under Forms and (b) arrives in that inbox. Until (b) has happened, inbox
  delivery is unverified.

Known limit: Netlify Forms also accepts direct posts to the form, which skip the
function's validation. The honeypot and Netlify's own spam filter still apply.

## Search settings

Generated at build time by `tools/site-files.mjs`: `robots.txt`, `sitemap.xml`,
`_headers`, `_redirects`, `404.html` and the business structured data.

- Default (preview): `X-Robots-Tag: noindex` on every response and a
  `robots.txt` that disallows everything.
- Launch: set `SITE_URL=https://<final domain>` and `SITE_INDEXABLE=true` for
  the production context in Netlify. Both are required, and Netlify deploy
  previews stay blocked whatever is set. The build then allows indexing, lists
  the sitemap, writes canonical links and adds the site address to the
  structured data.

## Hero background

The hero uses a branded static background (CSS, `.hero__bg`). The earlier
placeholder film was another firm's footage and has been removed. When Watts
supplies photography or film it owns, add it inside `.hero__stage` as
`<video class="hero__video">` or `<img class="hero__video">`.

## Owner decisions

See `docs/OWNER-REVIEW.md` for everything Watts needs to confirm.
