# Theo Elwell

Personal portfolio. Next.js 16 + Tailwind 4, deployed on Railway (project TheoElwell) from the `theoelwell-site` branch.

- `app/page.tsx`: all homepage copy, the Work list and the Xcadence feature.
- `content/instagram.json`: gallery posts and links.
- `content/socials.json`: public follower figures (snapshot, update by hand). Add private Insights figures to its `insights` array as { value, label, source } and they appear above the account rows.
- Media lives on the Railway volume at /data/media and is served by `app/media/instagram/[file]/route.ts`.
- Album artwork: upload `album-artwork.jpg` to the volume and the Music section shows it automatically in place of the typographic cover.
- Accent colour: `--color-acid` in `app/globals.css`.
