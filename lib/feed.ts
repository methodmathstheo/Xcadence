import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import instagram from "@/content/instagram.json";
import type { ResolvedMedia } from "@/lib/content";
import { recordLive, type Figure } from "@/lib/live";
import { oldestListed, parseTikTokEmbed, parseTikTokPost, type TikTokPost, type TikTokProfile } from "@/lib/tiktok";

/* The site follows the accounts on its own.
   Every five minutes the server reads the public TikTok profile and, where an Instagram token has been set in
   Railway, the Instagram accounts through Instagram's official API. Each pass:
   - copies anything new to the volume (so the site never depends on expiring links) and lists it in feed.json;
   - takes down anything that has been deleted, and removes its files;
   - hands the follower and view figures to lib/live.ts. */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const DATA_DIR = path.dirname(MEDIA_DIR);
const FEED_FILE = path.join(DATA_DIR, "feed.json");
const EVERY_MS = 5 * 60 * 1000;
const KEEP = 200;
const IG_API = "https://graph.instagram.com/v25.0";
/** Waits inside a pass. Tests shorten them. */
export const timing = { confirmMs: 45_000, gapMs: 1_500, retryMs: 40_000 };

const TIKTOK_HANDLES = ["theoelwell"];
/* One token per Instagram account, set as a Railway variable by the account's owner. `posts` decides whether
   that account's posts are followed or only its follower count is read. */
const IG_ACCOUNTS: { env: string; figure: Figure; posts: boolean }[] = [
  { env: "INSTAGRAM_TOKEN", figure: "ig", posts: true },
  { env: "INSTAGRAM_TOKEN_PRODUCTION", figure: "prod", posts: true },
  { env: "INSTAGRAM_TOKEN_METHODMATHS", figure: "mm", posts: false },
];

export type FeedMedia = { file: string; poster?: string; video: boolean };
export type FeedItem = {
  id: string;
  source: "tiktok" | "instagram";
  account: string;
  url: string;
  date: string;
  caption: string;
  plays: number | null;
  media: FeedMedia[];
  /** Was in the profile's own list when last looked at. A post that leaves the list is checked on its own page. */
  listed?: boolean;
  /** When the post's own page last showed it is still up. */
  seenAt?: number;
};
type Removed = { id: string; at: string; why: string };
type FeedFile = {
  updatedAt: string;
  items: FeedItem[];
  /** Posts from the site's own set (content/instagram.json) that have since been deleted from Instagram. */
  hidden: string[];
  /** Posts from the site's own set that Instagram's list has shown at least once: only these can be judged deleted. */
  seen: string[];
  removed: Removed[];
};

/* Only these hosts are ever downloaded from, whatever a page or API response says. */
const MEDIA_HOSTS = /(^|\.)(tiktokcdn(-[a-z]+)?\.com|tiktokv\.(com|eu|us)|tiktok\.com|byteoversea\.com|ibyteimg\.com|muscdn\.com|ttwstatic\.com|cdninstagram\.com|fbcdn\.net)$/;
const MAX_IMAGE = 25 * 1024 * 1024;
const MAX_VIDEO = 120 * 1024 * 1024;

const publicPath = (name: string) => `/media/instagram/${name}`;
const onDisk = (p: string) => path.join(MEDIA_DIR, path.basename(p));
const present = (p?: string) => !!p && fs.existsSync(onDisk(p)) && fs.statSync(onDisk(p)).size > 1000;
const stored = (media: FeedMedia[]) => media.length > 0 && media.every((m) => present(m.file) && (!m.poster || present(m.poster)));
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rawId = (i: FeedItem) => i.id.slice(i.id.indexOf(":") + 1);
const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

let cached: { stamp: string; file: FeedFile } | null = null;
/** feed.json as it stands. Read often (every media request checks it), so it is re-parsed only when the file changes. */
export function readFeedFile(): FeedFile {
  try {
    const st = fs.statSync(FEED_FILE);
    const stamp = `${st.mtimeMs}:${st.size}`;
    if (cached?.stamp === stamp) return cached.file;
    const j = JSON.parse(fs.readFileSync(FEED_FILE, "utf8"));
    const file: FeedFile = {
      updatedAt: typeof j?.updatedAt === "string" ? j.updatedAt : "",
      items: Array.isArray(j?.items) ? (j.items as FeedItem[]) : [],
      hidden: strings(j?.hidden),
      seen: strings(j?.seen),
      removed: Array.isArray(j?.removed) ? (j.removed as Removed[]) : [],
    };
    cached = { stamp, file };
    return file;
  } catch {
    return { updatedAt: "", items: [], hidden: [], seen: [], removed: [] };
  }
}
export const readFeed = () => readFeedFile().items;
/** Shortcodes of the site's own posts that are no longer on Instagram. Server-side only: pages leave these posts out. */
export const hiddenCodes = () => new Set(readFeedFile().hidden);
/** Changes whenever that set changes, without saying what is in it. An open page re-renders itself when it sees a new one. */
export const feedRev = () => crypto.createHash("sha256").update(readFeedFile().hidden.join(",")).digest("hex").slice(0, 12);

/** The followed posts, shaped like the gallery's own items. */
export function feedMedia(): ResolvedMedia[] {
  return readFeed().flatMap((p) =>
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
      plays: p.plays,
    })),
  );
}

function writeAtomic(file: string, data: string | Buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/** Copies one remote file to the volume. `base` is the file name without extension; returns its public path. */
async function save(url: string, base: string, kind: "image" | "video", headers: Record<string, string> = {}): Promise<string> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !MEDIA_HOSTS.test(u.hostname)) throw new Error(`host not allowed: ${u.hostname}`);
  if (!/^[A-Za-z0-9_-]+$/.test(base)) throw new Error("bad file name");
  const r = await fetch(u, { headers: { "user-agent": UA, ...headers }, cache: "no-store", signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const type = (r.headers.get("content-type") || "").toLowerCase();
  if (!type.startsWith(kind + "/")) throw new Error(`unexpected type ${type || "none"}`);
  const max = kind === "video" ? MAX_VIDEO : MAX_IMAGE;
  if (Number(r.headers.get("content-length") || 0) > max) throw new Error("too large");
  let buf: Buffer = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1000 || buf.length > max) throw new Error(`unexpected size ${buf.length}`);
  let ext = kind === "video" ? "mp4" : "jpg";
  if (kind === "image" && !type.includes("jpeg")) {
    try {
      const sharp = (await import("sharp")).default;
      buf = await sharp(buf).jpeg({ quality: 88 }).toBuffer();
    } catch {
      if (type.includes("webp")) ext = "webp";
      else if (type.includes("png")) ext = "png";
      else throw new Error(`cannot store image type ${type}`);
    }
  }
  if (kind === "video" && !type.includes("mp4")) throw new Error(`unexpected video type ${type}`);
  const name = `${base}.${ext}`;
  writeAtomic(path.join(MEDIA_DIR, name), buf);
  return publicPath(name);
}

type IgMedia = { id?: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; children?: { data?: IgMedia[] } };
type StaticPost = { shortcode: string; date: string; location: string | null; media: { file: string; poster?: string }[] };

const staticPosts = instagram.posts as StaticPost[];
const staticCodes = new Set(staticPosts.map((p) => p.shortcode));
const staticFiles = new Set(staticPosts.flatMap((p) => p.media.flatMap((m) => [m.file, m.poster ?? ""])).filter(Boolean).map((f) => path.basename(f)));
/* Only posts from the day of the site's newest hand-picked post onwards are brought in: older ones that were
   left out of the site on purpose stay out. */
const newestStatic = staticPosts.reduce((d, p) => (p.date > d ? p.date : d), "2000-01-01");

/** Deletes a followed post's files from the volume. Never touches the site's own set. */
function discard(item: FeedItem) {
  for (const m of item.media) {
    for (const f of [m.file, m.poster]) {
      if (!f) continue;
      const name = path.basename(f);
      if (staticFiles.has(name) || !/^[A-Za-z0-9_-]+\.(jpg|webp|png|mp4)$/.test(name)) continue;
      try {
        fs.rmSync(path.join(MEDIA_DIR, name), { force: true });
      } catch {
        // Left behind: it is no longer listed, so nothing links to it.
      }
    }
  }
}

type State = { running: boolean; timer: ReturnType<typeof setInterval> | null; lastRun: string | null; failed: Map<string, number> };
const g = globalThis as unknown as { __feedSync?: State };
const state = (g.__feedSync ??= { running: false, timer: null, lastRun: null, failed: new Map() });
const RETRY_FAILED_MS = 20 * 60 * 1000;

type Gone = { item: FeedItem; why: string };

/* ---------------------------------------------------------------- TikTok */

async function tiktokProfile(handle: string): Promise<{ profile: TikTokProfile; cookie: string }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://www.tiktok.com/embed/@${handle}`, {
      headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
      return { profile: parseTikTokEmbed(await res.text(), handle), cookie };
    }
    // Busy or briefly refused: one more try before giving this pass up.
    if (attempt >= 1 || (res.status !== 429 && res.status < 500)) throw new Error(`HTTP ${res.status}`);
    await pause(timing.retryMs);
  }
}

/** One post's own page. Any failure to read it is "no answer", never "gone". */
async function tiktokPost(handle: string, id: string): Promise<{ post: TikTokPost; cookie: string }> {
  try {
    const res = await fetch(`https://www.tiktok.com/@${handle}/video/${id}`, {
      headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9", accept: "text/html,application/xhtml+xml" },
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return { post: parseTikTokPost("", id), cookie: "" };
    const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    return { post: parseTikTokPost(await res.text(), id), cookie };
  } catch {
    return { post: parseTikTokPost("", id), cookie: "" };
  }
}

async function syncTikTok(handle: string, known: Map<string, FeedItem>): Promise<{ items: FeedItem[]; removed: Gone[] }> {
  const { profile, cookie } = await tiktokProfile(handle);
  const hdr = { referer: "https://www.tiktok.com/", ...(cookie ? { cookie } : {}) };
  const mine = [...known.values()].filter((i) => i.source === "tiktok" && i.account === handle);
  const listed = new Set(profile.videos.map((v) => `tiktok:${v.id}`));
  const out: FeedItem[] = [];
  let added = 0;
  let views = 0;

  // The figures as they stand, straight away; the pass may take a while longer (downloads, checking a deletion).
  if (profile.followers !== null) recordLive("ttFollowers", profile.followers);
  if (profile.videos.length > 0 || mine.length === 0) {
    const inList = profile.videos.reduce((n, v) => n + (v.plays ?? known.get(`tiktok:${v.id}`)?.plays ?? 0), 0);
    recordLive("ttViews", inList + mine.filter((i) => !listed.has(i.id)).reduce((n, i) => n + (i.plays ?? 0), 0));
  }

  for (const v of profile.videos) {
    const id = `tiktok:${v.id}`;
    const prev = known.get(id);
    views += v.plays ?? prev?.plays ?? 0;
    let media = prev?.media ?? [];
    if (!stored(media)) {
      if (Date.now() - (state.failed.get(id) ?? 0) < RETRY_FAILED_MS) continue; // would not download just now: try again later
      try {
        if (v.play) {
          const poster = v.cover ? await save(v.cover, `tt_${v.id}`, "image", hdr).catch(() => undefined) : undefined;
          media = [{ file: await save(v.play, `tt_${v.id}`, "video", hdr), poster, video: true }];
        } else {
          // A photo post: its pictures are on the post's own page.
          const { post, cookie: c } = await tiktokPost(handle, v.id);
          if (post.status !== 0) throw new Error(post.status === null ? "its page gave no answer" : `TikTok answered ${post.status}`);
          if (post.images.length === 0) throw new Error("no video or pictures to copy");
          const h = { referer: "https://www.tiktok.com/", ...(c ? { cookie: c } : {}) };
          media = [];
          for (let n = 0; n < post.images.length && n < 20; n++) media.push({ file: await save(post.images[n], `tt_${v.id}_${n + 1}`, "image", h), video: false });
        }
        added++;
      } catch (e) {
        state.failed.set(id, Date.now());
        console.log(`[sync] tiktok ${v.id}: not stored (${e instanceof Error ? e.message : String(e)})`);
        continue;
      }
    }
    out.push({ id, source: "tiktok", account: handle, url: `https://www.tiktok.com/@${handle}/video/${v.id}`, date: v.date, caption: v.desc, plays: v.plays ?? prev?.plays ?? null, media, listed: true });
  }

  /* Posts the site holds that are not in the profile's list. Either they are simply older than the list reaches,
     or they have been deleted or made private. Two ways to tell:
     - the list is in date order, so a post newer than its oldest entry has to be in it. One that is missing has
       been taken down;
     - the post's own page says whether it exists. */
  const tail = oldestListed(profile.videos.map((v) => v.id));
  const inWindow = (i: FeedItem, t: string | null = tail) => t !== null && BigInt(rawId(i)) > BigInt(t);
  const unlisted = mine.filter((i) => !listed.has(i.id));
  const urgent = (i: FeedItem) => (i.listed || inWindow(i) ? 1 : 0); // only just left the list, or should still be in it
  unlisted.sort((a, b) => urgent(b) - urgent(a) || (a.seenAt ?? 0) - (b.seenAt ?? 0));
  const nUrgent = unlisted.filter(urgent).length;
  // Every pass looks at the urgent ones and a share of the rest, so each older post is re-checked at least every half hour.
  const budget = Math.min(unlisted.length, Math.min(nUrgent, 6) + Math.min(4, Math.max(2, Math.ceil((unlisted.length - nUrgent) / 6))));
  const answers = new Map<string, TikTokPost>();
  for (const i of unlisted.slice(0, budget)) {
    answers.set(i.id, (await tiktokPost(handle, rawId(i))).post);
    await pause(timing.gapMs);
  }
  const status = (i: FeedItem) => answers.get(i.id)?.status ?? null;
  const byList = unlisted.filter((i) => inWindow(i) && status(i) !== 0);
  const byPage = unlisted.filter((i) => !inWindow(i) && status(i) !== null && status(i) !== 0);

  const removed: Gone[] = [];
  if (byList.length || byPage.length) {
    /* Nothing is removed on one reading. A post goes only if a second reading, a little later, says the same, and
       for the page check only if TikTok is showing this server another of the account's posts at that moment
       (so being blocked is never mistaken for a deletion). */
    const witnessId = profile.videos[0]?.id ?? unlisted.filter((i) => status(i) === 0).map(rawId)[0];
    const witness = async () => !!witnessId && (await tiktokPost(handle, witnessId)).post.status === 0;
    const trusted = byPage.length > 0 && (await witness());
    await pause(timing.confirmMs);
    if (byList.length) {
      const again = await tiktokProfile(handle).then((r) => r.profile).catch(() => null);
      const ids = again?.videos.map((v) => v.id) ?? [];
      const tail2 = oldestListed(ids);
      for (const i of byList) {
        if (ids.length > 0 && !ids.includes(rawId(i)) && inWindow(i, tail2)) removed.push({ item: i, why: "gone from the profile's list while older posts are still in it" });
      }
    }
    if (trusted) {
      const still: Gone[] = [];
      for (const i of byPage) {
        const s = (await tiktokPost(handle, rawId(i))).post.status;
        if (s !== null && s !== 0) still.push({ item: i, why: `its page now answers ${s}${s === 10204 ? " (item doesn't exist)" : ""}` });
        await pause(timing.gapMs);
      }
      if (still.length && (await witness())) removed.push(...still);
    }
  }

  const gone = new Set(removed.map((r) => r.item.id));
  for (const i of unlisted) {
    if (gone.has(i.id)) continue;
    const a = answers.get(i.id);
    const kept: FeedItem = { ...i };
    if (a?.status === 0) {
      kept.listed = false;
      kept.seenAt = Date.now();
      if (a.plays !== null) kept.plays = a.plays;
    }
    views += kept.plays ?? 0;
    out.push(kept);
  }

  if (profile.videos.length > 0 || mine.length === 0) recordLive("ttViews", views);
  const total = [...answers.values()].map((a) => a.posts).find((n) => n !== null);
  console.log(
    `[sync] tiktok @${handle}: ${profile.videos.length} in the list (${added} new), ${unlisted.length} older (${answers.size} checked), ${removed.length} removed, ${views} views` +
      (total !== undefined ? `, holding ${out.length} of ${total} posts` : ""),
  );
  return { items: out, removed };
}

/* ------------------------------------------------------------- Instagram */

type Stored = { origin: string; token: string; refreshedAt: number };
const tokenFile = (env: string) => path.join(DATA_DIR, `.${env.toLowerCase()}.json`);
const fingerprint = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);

/** The token to use for an account: the Railway variable, or the refreshed copy of it kept on the volume. */
function tokenFor(env: string): Stored | null {
  const fromEnv = (process.env[env] || "").trim();
  if (!fromEnv) return null;
  const origin = fingerprint(fromEnv);
  try {
    const s = JSON.parse(fs.readFileSync(tokenFile(env), "utf8")) as Stored;
    if (s.origin === origin && s.token) return s;
  } catch {}
  return { origin, token: fromEnv, refreshedAt: 0 };
}

/** One call to Instagram's API. `token` is added unless the address already carries it (a "next page" link). */
async function ig(url: string, token?: string): Promise<Record<string, unknown>> {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== "graph.instagram.com") throw new Error(`not Instagram's API: ${u.hostname}`);
  if (token) u.searchParams.set("access_token", token);
  const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(`HTTP ${r.status} ${String((j.error as { message?: string } | undefined)?.message ?? "").slice(0, 140)}`);
  return j;
}

/** Long-lived tokens last 60 days; refreshing one that is at least a day old extends it. Done weekly. */
async function keepFresh(env: string, s: Stored): Promise<Stored> {
  const week = 7 * 24 * 60 * 60 * 1000;
  if (Date.now() - s.refreshedAt < week) return s;
  try {
    const j = await ig("https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token", s.token);
    const next = { origin: s.origin, token: typeof j.access_token === "string" ? j.access_token : s.token, refreshedAt: Date.now() };
    writeAtomic(tokenFile(env), JSON.stringify(next));
    fs.chmodSync(tokenFile(env), 0o600);
    console.log(`[sync] instagram ${env}: token refreshed`);
    return next;
  } catch (e) {
    // A token younger than a day cannot be refreshed yet: note the attempt and try again in six hours.
    const next = { ...s, refreshedAt: Date.now() - week + 6 * 60 * 60 * 1000 };
    try {
      writeAtomic(tokenFile(env), JSON.stringify(next));
      fs.chmodSync(tokenFile(env), 0o600);
    } catch {}
    console.log(`[sync] instagram ${env}: token not refreshed yet (${e instanceof Error ? e.message : String(e)})`);
    return next;
  }
}

/** Every post on the account, newest first. `whole` is false if any page of the list could not be read. */
async function igPosts(token: string): Promise<{ posts: IgMedia[]; whole: boolean }> {
  const fields = (caption: boolean) => `id,${caption ? "caption," : ""}media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}`;
  let page = await ig(`${IG_API}/me/media?limit=50&fields=${fields(true)}`, token).catch(() => ig(`${IG_API}/me/media?limit=50&fields=${fields(false)}`, token));
  const posts: IgMedia[] = [];
  for (let n = 0; ; n++) {
    posts.push(...((Array.isArray(page.data) ? page.data : []) as IgMedia[]));
    const next = (page.paging as { next?: unknown } | undefined)?.next;
    if (typeof next !== "string") return { posts, whole: true };
    if (n >= 40) return { posts, whole: false };
    try {
      page = await ig(next);
    } catch {
      return { posts, whole: false };
    }
  }
}

const igCode = (permalink?: string) => permalink?.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];

type IgPass = { account: string; items: FeedItem[]; live: Set<string> | null };

async function syncInstagram(acct: (typeof IG_ACCOUNTS)[number], known: Map<string, FeedItem>): Promise<IgPass | null> {
  const stored_ = tokenFor(acct.env);
  if (!stored_) return null;
  const s = await keepFresh(acct.env, stored_);

  const me = await ig(`${IG_API}/me?fields=user_id,username,followers_count,media_count`, s.token).catch(() => ig(`${IG_API}/me?fields=user_id,username`, s.token));
  const username = typeof me.username === "string" ? me.username : acct.env;
  if (typeof me.followers_count === "number") recordLive(acct.figure, me.followers_count);
  if (!acct.posts) {
    console.log(`[sync] instagram @${username}: followers ${me.followers_count ?? "not given"}`);
    return null;
  }

  const { posts, whole } = await igPosts(s.token);
  const codes = new Set<string>();
  const out: FeedItem[] = [];
  let added = 0;
  for (const p of posts) {
    const code = igCode(p.permalink);
    if (!code) continue;
    codes.add(code);
    if (staticCodes.has(code)) continue; // already part of the site's own set
    const date = (p.timestamp || new Date().toISOString()).slice(0, 10);
    if (date < newestStatic) continue;
    const id = `instagram:${code}`;
    const prev = known.get(id);
    let media = prev?.media ?? [];
    if (!stored(media)) {
      const parts = p.media_type === "CAROUSEL_ALBUM" ? (p.children?.data ?? []) : [p];
      media = [];
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const base = `${code}_${i + 1}`;
        try {
          if (part.media_type === "VIDEO") {
            const poster = part.thumbnail_url ? await save(part.thumbnail_url, base, "image").catch(() => undefined) : undefined;
            if (part.media_url) media.push({ file: await save(part.media_url, base, "video"), poster, video: true });
            else if (poster) media.push({ file: poster, video: false }); // Instagram withholds some reel files; keep the frame
          } else if (part.media_url) {
            media.push({ file: await save(part.media_url, base, "image"), video: false });
          }
        } catch (e) {
          console.log(`[sync] instagram ${code} part ${i + 1}: not stored (${e instanceof Error ? e.message : String(e)})`);
        }
      }
      if (!media.length) continue;
      added++;
    }
    out.push({ id, source: "instagram", account: username, url: p.permalink!, date, caption: (p.caption || "").trim(), plays: null, media, listed: true });
  }
  /* The list is only used to judge deletions when all of it was read and it is about as long as Instagram says
     the account is: a short or failed read must never look like a mass deletion. */
  const expected = typeof me.media_count === "number" ? me.media_count : null;
  const trusted = whole && codes.size > 0 && (expected === null || codes.size >= expected * 0.8);
  console.log(`[sync] instagram @${username}: followers ${me.followers_count ?? "not given"}, ${codes.size} posts listed${trusted ? "" : " (list not complete: deletions not judged)"}, ${out.length} followed, ${added} stored this pass`);
  return { account: username, items: out, live: trusted ? codes : null };
}

/* ------------------------------------------------------------------ loop */

export async function syncOnce(): Promise<void> {
  if (state.running) return;
  state.running = true;
  try {
    if (!fs.existsSync(DATA_DIR)) return; // no volume (local preview): nothing to keep
    const before = readFeedFile();
    const file: FeedFile = structuredClone(before);
    const known = new Map(file.items.map((i) => [i.id, i]));
    const hidden = new Set(file.hidden);
    const seen = new Set(file.seen);
    const take = (i: FeedItem, why: string) => {
      known.delete(i.id);
      discard(i);
      file.removed.push({ id: i.id, at: new Date().toISOString(), why });
      console.log(`[sync] ${i.source} ${rawId(i)}: taken off the site (${why})`);
    };

    for (const h of TIKTOK_HANDLES) {
      try {
        const pass = await syncTikTok(h, known);
        for (const i of [...known.values()]) if (i.source === "tiktok" && i.account === h) known.delete(i.id);
        for (const i of pass.items) known.set(i.id, i);
        for (const r of pass.removed) take(r.item, r.why);
      } catch (e) {
        console.log(`[sync] tiktok @${h}: unavailable (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    for (const a of IG_ACCOUNTS) {
      try {
        const pass = await syncInstagram(a, known);
        if (!pass) continue;
        for (const i of pass.items) known.set(i.id, i);
        if (!pass.live) continue;
        // Followed posts that are no longer on the account.
        for (const i of [...known.values()]) {
          if (i.source === "instagram" && i.account === pass.account && !pass.live.has(rawId(i))) take(i, "deleted from Instagram");
        }
        // The site's own posts from this account: hide the ones Instagram has listed before and no longer does.
        for (const p of staticPosts) {
          if ((p.location || "").replace(/^@/, "").toLowerCase() !== pass.account.toLowerCase()) continue;
          if (pass.live.has(p.shortcode)) {
            seen.add(p.shortcode);
            if (hidden.delete(p.shortcode)) console.log(`[sync] instagram ${p.shortcode}: back on Instagram, shown again`);
          } else if (seen.has(p.shortcode) && !hidden.has(p.shortcode)) {
            hidden.add(p.shortcode);
            file.removed.push({ id: `instagram:${p.shortcode}`, at: new Date().toISOString(), why: "deleted from Instagram" });
            console.log(`[sync] instagram ${p.shortcode}: taken off the site (deleted from Instagram)`);
          }
        }
      } catch (e) {
        console.log(`[sync] instagram ${a.env}: unavailable (${e instanceof Error ? e.message : String(e)})`);
      }
    }

    const sorted = [...known.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
    for (const i of sorted.slice(KEEP)) discard(i);
    const next = { items: sorted.slice(0, KEEP), hidden: [...hidden].sort(), seen: [...seen].sort(), removed: file.removed.slice(-100) };
    const same = (f: FeedFile) => JSON.stringify({ items: f.items, hidden: f.hidden, seen: f.seen, removed: f.removed });
    if (JSON.stringify(next) !== same(before)) writeAtomic(FEED_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), ...next }));
    state.lastRun = new Date().toISOString();
  } finally {
    state.running = false;
  }
}

/** Starts the five-minute loop once per server process. */
export function startSync() {
  if (state.timer) return;
  state.timer = setInterval(() => void syncOnce().catch((e) => console.log("[sync] failed", String(e))), EVERY_MS);
  setTimeout(() => void syncOnce().catch((e) => console.log("[sync] failed", String(e))), 4000);
}

export const lastSync = () => state.lastRun;
