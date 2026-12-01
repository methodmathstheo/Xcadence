/* Reads the data TikTok publishes on a profile's public embed page. No imports, so it can be tested on its own. */

export type TikTokVideo = { id: string; desc: string; plays: number | null; cover: string | null; play: string | null; date: string };
export type TikTokProfile = { followers: number | null; videos: TikTokVideo[] };

/** A TikTok video id carries its upload time in its top 32 bits. */
export function dateFromVideoId(id: string): string {
  const seconds = Number(BigInt(id) >> BigInt(32));
  const d = new Date(seconds * 1000);
  return Number.isFinite(seconds) && d.getUTCFullYear() > 2015 && d.getUTCFullYear() < 2100 ? d.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

export function parseTikTokEmbed(html: string, handle: string): TikTokProfile {
  const m = html.match(/<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no data in the page");
  const data = JSON.parse(m[1])?.source?.data?.[`/embed/@${handle}`];
  if (!data) throw new Error("no profile in the page data");
  const followers = Number(data.userInfo?.followerCount);
  const videos: TikTokVideo[] = [];
  for (const v of Array.isArray(data.videoList) ? data.videoList : []) {
    const id = String(v?.id ?? "");
    if (!/^\d{15,22}$/.test(id) || v?.privateItem) continue;
    const str = (x: unknown) => (typeof x === "string" && x.startsWith("https://") ? x : null);
    videos.push({
      id,
      desc: typeof v.desc === "string" ? v.desc.trim() : "",
      plays: Number.isFinite(Number(v.playCount)) ? Number(v.playCount) : null,
      cover: str(v.originCoverUrl) ?? str(v.coverUrl),
      play: str(v.playAddr),
      date: dateFromVideoId(id),
    });
  }
  return { followers: Number.isFinite(followers) ? followers : null, videos };
}
