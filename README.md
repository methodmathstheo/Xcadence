# Theo Elwell

Personal portfolio. Next.js 16 + Tailwind 4, deployed on Railway (project TheoElwell) from the `theoelwell-site` branch.

- `app/page.tsx`: all homepage copy, the Work list and the Xcadence feature. BYKAIZEN (the clothing label, live at bykaizen.up.railway.app, code in the `bykaizen` repo) has a Work row and a Websites card; its accent is `--color-pink-hi`.
- `content/instagram.json`: gallery posts and links.
- `content/socials.json`: public follower figures (snapshot, update by hand). Add private Insights figures to its `insights` array as { value, label, source } and they appear above the account rows.
- Media lives on the Railway volume at /data/media and is served by `app/media/instagram/[file]/route.ts`.
- Album artwork: upload `album-artwork.jpg` to the volume and the Music section shows it automatically in place of the typographic cover.
- Accent colour: `--color-acid` in `app/globals.css`.

## Live figures

The Follow section and the Methodmaths follower count read `/api/stats` and refresh each minute. `lib/live.ts` reads the public pages on the server (cached 15 minutes), falls back to figures pushed to the volume (`POST /api/stats` with the `INGEST_KEY` header, body `{"figures": {"mm": 17049, "ig": 1658, "prod": 44, "prodReelViews": 652, "ttViews": 44066, "ttFollowers": 704}}`), then to the snapshot in `content/socials.json`. A source that refuses the server is left alone for six hours. Start-up logs show which sources answered (`[live] ...`).

## Brand images, screenshots and reels

`.github/workflows/assets.yml` runs `scripts/fetch_assets.sh` on a GitHub runner whenever `scripts/assets.mode` changes, and pushes the results to the scratch branch `theoelwell-assets` (never the site branch). Mode `assets` fetches the Methodmaths logo and product shot, screenshots of live sites and the Methodmaths short videos; mode `verify` screenshots this site section by section and prints its live figures. Mode `bykaizen` screenshots the BYKAIZEN home page for its Websites card, and mode `headers` prints every live site's https status and security headers. Optimised copies live in `public/brand`, `public/sites` and `public/reels`.

## Security

- `next.config.ts` sends a Content-Security-Policy (own origin only), HSTS, `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy with every response.
- The upload endpoints (`/api/ingest`, `POST /api/stats`) answer 403 unless `INGEST_KEY` is set in Railway. It is left empty; set a fresh random value only while loading media, then clear it again. While it is set, the policy also allows fetches from Instagram's media hosts.
- No secrets live in the repository.

## New posts, picked up automatically

`lib/feed.ts` runs every ten minutes on the server (started from `instrumentation.ts`):

- **TikTok**: reads the public profile embed for `@theoelwell`, copies any new video and its cover to the volume and lists it in `/data/feed.json`.
- **Instagram**: Instagram gives servers an empty page, so this goes through Instagram's own API and only runs once a token is set in Railway. Variables: `INSTAGRAM_TOKEN` (@theoelwell), `INSTAGRAM_TOKEN_PRODUCTION` (@prodtagyourit), `INSTAGRAM_TOKEN_METHODMATHS` (follower count only). Each is a long-lived Instagram user token for a professional account with `instagram_business_basic`; the server refreshes it weekly and keeps the refreshed copy on the volume. With a token set, that account's follower count is live too.

The gallery page and the Latest strip read `/api/feed` and add those posts to the site's own set. Start-up and each pass log `[sync] ...` lines.

`content/instagram.json` → `profile.soundcloud` and `profile.spotify`: put the profile links there and the Music section shows Listen buttons.
