/* Reads the data TikTok publishes on its public pages. No imports, so it can be tested on its own. */

export type TikTokVideo = { id: string; desc: string; plays: number | null; cover: string | null; play: string | null; date: string };
export type TikTokProfile = { followers: number | null; videos: TikTokVideo[] };

/** A TikTok video id carries its upload time in its top 32 bits. */
export function dateFromVideoId(id: string): string {
  const seconds = Number(BigInt(id) >> BigInt(32));
  const d = new Date(seconds * 1000);
  return Number.isFinite(seconds) && d.getUTCFullYear() > 2015 && d.getUTCFullYear() < 2100 ? d.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

const https = (x: unknown) => (typeof x === "string" && x.startsWith("https://") ? x : null);
const count = (x: unknown) => (x !== null && x !== undefined && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);

/** The profile embed (tiktok.com/embed/@handle): follower count and the profile's most recent posts. */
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
    videos.push({
      id,
      desc: typeof v.desc === "string" ? v.desc.trim() : "",
      plays: count(v.playCount),
      cover: https(v.originCoverUrl) ?? https(v.coverUrl),
      play: https(v.playAddr), // empty for a photo post
      date: dateFromVideoId(id),
    });
  }
  return { followers: Number.isFinite(followers) ? followers : null, videos };
}

/** The id of the oldest post in the date-ordered part of a profile list. Pinned posts come first, in any order,
    so the date-ordered part is the longest run at the end in which each post is older than the one before it.
    Any public post newer than this one has to be in the list; one that is not has been taken down. */
export function oldestListed(ids: string[]): string | null {
  let start = ids.length - 1;
  while (start > 0 && BigInt(ids[start - 1]) > BigInt(ids[start])) start--;
  // A run of one says nothing about order: without at least two posts in date order, draw no conclusion.
  return ids.length - start >= 2 ? ids[ids.length - 1] : null;
}

export type TikTokPost = {
  /** 0: the post is up. Another number: TikTok's reason it is not (10204 = "item doesn't exist"). null: the page gave no answer. */
  status: number | null;
  plays: number | null;
  desc: string;
  /** The pictures of a photo post, in order. */
  images: string[];
  cover: string | null;
  play: string | null;
  /** Figures for the account that TikTok prints on every post page. */
  followers: number | null;
  posts: number | null;
};

const NO_ANSWER: TikTokPost = { status: null, plays: null, desc: "", images: [], cover: null, play: null, followers: null, posts: null };

/** A post's own page (tiktok.com/@handle/video/id): whether it still exists, its exact play count, and a photo post's pictures. */
export function parseTikTokPost(html: string, id: string): TikTokPost {
  const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return NO_ANSWER;
  let detail: Record<string, unknown> | undefined;
  try {
    detail = JSON.parse(m[1])?.__DEFAULT_SCOPE__?.["webapp.video-detail"];
  } catch {
    return NO_ANSWER;
  }
  if (!detail || typeof detail.statusCode !== "number") return NO_ANSWER;
  if (detail.statusCode !== 0) return { ...NO_ANSWER, status: detail.statusCode };
  const item = (detail.itemInfo as { itemStruct?: Record<string, any> } | undefined)?.itemStruct; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!item || String(item.id) !== id) return NO_ANSWER; // an answer about some other post is no answer about this one
  const images: string[] = [];
  for (const im of Array.isArray(item.imagePost?.images) ? item.imagePost.images : []) {
    const u = https(Array.isArray(im?.imageURL?.urlList) ? im.imageURL.urlList[0] : null);
    if (u) images.push(u);
  }
  return {
    status: 0,
    plays: count(item.stats?.playCount) ?? count(item.statsV2?.playCount),
    desc: typeof item.desc === "string" ? item.desc.trim() : "",
    images,
    cover: https(item.video?.originCover) ?? https(item.video?.cover),
    play: https(item.video?.playAddr),
    followers: count(item.authorStats?.followerCount),
    posts: count(item.authorStats?.videoCount),
  };
}
