import { feedMedia, feedRev, lastSync } from "@/lib/feed";

// Posts the server is following (TikTok, and Instagram where a token is set), shaped like the gallery's own items.
// `rev` changes when one of the site's own posts is deleted or restored. Open pages re-read this each minute.

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ checkedAt: lastSync(), items: feedMedia(), rev: feedRev() }, { headers: { "Cache-Control": "public, max-age=20" } });
}
