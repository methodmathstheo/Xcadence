import { lastSync, readFeed } from "@/lib/feed";

// Posts picked up since the site was built (TikTok, and Instagram where a token is set), shaped like the gallery's own items.

export const dynamic = "force-dynamic";

export async function GET() {
  const items = readFeed().flatMap((p) =>
    p.media.map((m, i) => ({
      file: m.file,
      poster: m.poster,
      video: m.video,
      alt: `${p.source === "tiktok" ? "TikTok" : "Instagram"} post by @${p.account}`,
      remote: "",
      src: m.video ? (m.poster ?? m.file) : m.file,
      videoSrc: m.video ? m.file : null,
      postShortcode: `${p.id}:${i}`,
      postUrl: p.url,
      caption: p.caption,
      date: p.date,
      location: p.source === "tiktok" ? `TikTok · @${p.account}` : `@${p.account}`,
    })),
  );
  return Response.json({ checkedAt: lastSync(), items }, { headers: { "Cache-Control": "public, max-age=60" } });
}
