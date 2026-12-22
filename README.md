# Theo Elwell

Personal portfolio. Next.js 16 + Tailwind 4, deployed on Railway (project TheoElwell) from the `theoelwell-site` branch.

- `app/page.tsx`: all homepage copy, the Work list, the Modelling section and the Xcadence feature. BYKAIZEN (the clothing label, live at bykaizen.up.railway.app, code in the `bykaizen` repo) has a Work row and a Websites card; its accent is `--color-pink-hi`.
- `content/instagram.json`: gallery posts and links.
- `content/socials.json`: public follower figures (snapshot, update by hand). Add private Insights figures to its `insights` array as { value, label, source } and they appear above the account rows.
- Media lives on the Railway volume at /data/media and is served by `app/media/instagram/[file]/route.ts`.
- Album artwork: upload `album-artwork.jpg` to the volume and the Music section shows it automatically in place of the typographic cover.
- Accent colour: `--color-acid` in `app/globals.css`.

## Live figures

The Follow section and the Methodmaths follower count come from `lib/live.ts`. The sync loop (below) hands it each figure as it reads it, and every read is also kept on the volume (`/data/live.json`), so a restart opens on the last known figures. For each figure the newest of three is shown: the latest read, figures pushed by hand (`POST /api/stats` with the `INGEST_KEY` header, body `{"figures": {"mm": 17049, "ig": 1658, "prod": 44, "prodReelViews": 652}}`), and the snapshot in `content/socials.json`. A read less than 25 minutes old shows as "Live"; anything older shows its date.

- **TikTok views** are the sum of the play counts of every public post on `@theoelwell`: the posts in the profile's list, plus older ones the site holds (their exact counts are read from each post's own page). Deleting a post takes its plays off the total.
- **Instagram** figures stay on the snapshot until a token is set (see below).

The home page and gallery are rendered for each visit (`dynamic = "force-dynamic"`), so the HTML already carries the current figures and posts. Open pages re-read `/api/stats` and `/api/feed` each minute.

## Brand images, screenshots and reels

`.github/workflows/assets.yml` runs `scripts/fetch_assets.sh` on a GitHub runner whenever `scripts/assets.mode` changes, and pushes the results to the scratch branch `theoelwell-assets` (never the site branch). Mode `assets` fetches the Methodmaths logo and product shot, screenshots of live sites and the Methodmaths short videos; mode `verify` screenshots this site section by section and prints its live figures and feed. Mode `bykaizen` screenshots the BYKAIZEN home page for its Websites card, and mode `headers` prints every live site's https status and security headers. Optimised copies live in `public/brand`, `public/sites` and `public/reels`.

## Security

- `next.config.ts` sends a Content-Security-Policy (own origin only), HSTS, `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy with every response.
- The upload endpoints (`/api/ingest`, `POST /api/stats`) answer 403 unless `INGEST_KEY` is set in Railway. It is left empty; set a fresh random value only while loading media, then clear it again. While it is set, the policy also allows fetches from Instagram's media hosts.
- No secrets live in the repository.

## Following the accounts: new posts, deleted posts

`lib/feed.ts` runs on the server, reading Instagram every minute and TikTok every five, (started from `instrumentation.ts`). Each pass logs `[sync] ...` lines.

- **TikTok** (`@theoelwell`, no login needed): reads the public profile embed. New videos and their covers are copied to the volume; photo posts are copied from the post's own page. Everything is listed in `/data/feed.json`.
- **Deleted on TikTok**: a post the site holds that is no longer in the profile's list is checked two ways. The list is in date order, so a post newer than its oldest entry must be in it; and the post's own page says whether it exists. Nothing is removed on one reading: the same answer has to come back about 45 seconds later, and for the page check TikTok must be showing the server another of the account's posts at that moment (so a block is never mistaken for a deletion). A removed post leaves `feed.json` and its files are deleted from the volume. Older posts that have simply dropped off the list are kept and re-checked at least every half hour.
- **Instagram**: Instagram gives servers an empty page, so this goes through Instagram's own API and only runs once a token is set in Railway. Variables: `INSTAGRAM_TOKEN` (@theoelwell), `INSTAGRAM_TOKEN_PRODUCTION` (@prodtagyourit), `INSTAGRAM_TOKEN_METHODMATHS` (follower count only). Each is a long-lived Instagram user token for a professional account with `instagram_business_basic`; the server refreshes it weekly and keeps the refreshed copy on the volume. With a token set: the follower count is live, every post on the account is copied in with all its frames (standing in for any partial copy in `content/instagram.json`), new ones arrive within a minute or two, a followed post that is deleted is removed with its files, and a post from the site's own set (`content/instagram.json`) that is deleted is hidden: pages leave it out and `/media/instagram/<file>` answers 404 for it. A post from the site's own set is only judged deleted once Instagram's list has shown it at least once, and deletions are only judged from a complete list.

`/api/feed` returns the followed posts and `rev`, which changes when one of the site's own posts is hidden or restored; an open page then re-renders itself (`FeedWatch` in `components/LiveFeed.tsx`).

## Modelling and digitals

`content/modelling.json`: `files` lists the digitals committed under `public/modelling/` (each needs a `-thumb.jpg` grid copy beside it, and its embedded location and device data stripped), `posts` lists Instagram shortcodes to show as digitals, `match` is the caption pattern (default: the words "digitals" or "polaroids") by which a followed Instagram photo joins the Digitals grid on its own, and `lead` is the photo shown until there are any.

`content/instagram.json` → `profile.soundcloud` and `profile.spotify`: put the profile links there and the Music section shows Listen buttons.

## Beats for sale

`content/beats.json` lists the beats in the Music section; an empty list (`[]`) hides the section and its menu link. Each entry has a 60 second preview at `public/beats/<slug>.mp3` with the producer tag laid over it, and `peaks` (72 levels, 0 to 100) for its waveform. Only commit tagged previews: anything in `public/` can be downloaded. Untagged files are sent by hand after an enquiry.
