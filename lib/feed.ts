import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import instagram from "@/content/instagram.json";
import { recordLive, type Figure } from "@/lib/live";
import { parseTikTokEmbed } from "@/lib/tiktok";

/* New posts, picked up on their own.
   Every ten minutes the server reads the public TikTok profile and, where an Instagram token has been set
   in Railway, the Instagram accounts through Instagram's official API. Anything not seen before is copied
   to the volume (so the site never depends on expiring links) and listed in feed.json beside it. */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const DATA_DIR = path.dirname(MEDIA_DIR);
const FEED_FILE = path.join(DATA_DIR, "feed.json");
const EVERY_MS = 10 * 60 * 1000;
const KEEP = 80;
const IG_API = "https://graph.instagram.com/v25.0";

const TIKTOK_HANDLES = ["theoelwell"];
/* One token per Instagram account, set as a Railway variable by the account's owner. `posts` decides whether
   that account's new posts join the gallery or only its follower count is read. */
const IG_ACCOUNTS: { env: string; figure: Figure; posts: boolean }[] = [
  { env: "INSTAGRAM_TOKEN", figure: "ig", posts: true },
  { env: "INSTAGRAM_TOKEN_PRODUCTION", figure: "prod", posts: true },
  { env: "INSTAGRAM_TOKEN_METHODMATHS", figure: "mm", posts: false },
];

export type FeedMedia = { file: string; poster?: string; video: boolean };
export type FeedItem = { id: string; source: "tiktok" | "instagram"; account: string; url: string; date: string; caption: string; plays: number | null; media: FeedMedia[] };

/* Only these hosts are ever downloaded from, whatever a page or API response says. */
const MEDIA_HOSTS = /(^|\.)(tiktokcdn(-[a-z]+)?\.com|tiktokv\.(com|eu|us)|tiktok\.com|byteoversea\.com|ibyteimg\.com|muscdn\.com|ttwstatic\.com|cdninstagram\.com|fbcdn\.net)$/;
const MAX_IMAGE = 25 * 1024 * 1024;
const MAX_VIDEO = 120 * 1024 * 1024;

const publicPath = (name: string) => `/media/instagram/${name}`;
const onDisk = (p: string) => path.join(MEDIA_DIR, path.basename(p));
const present = (p?: string) => !!p && fs.existsSync(onDisk(p)) && fs.statSync(onDisk(p)).size > 1000;

export function readFeed(): FeedItem[] {
  try {
    const j = JSON.parse(fs.readFileSync(FEED_FILE, "utf8"));
    return Array.isArray(j?.items) ? (j.items as FeedItem[]) : [];
  } catch {
    return [];
  }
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

type State = { running: boolean; timer: ReturnType<typeof setInterval> | null; lastRun: string | null; failed: Map<string, number> };
const g = globalThis as unknown as { __feedSync?: State };
const state = (g.__feedSync ??= { running: false, timer: null, lastRun: null, failed: new Map() });
const RETRY_FAILED_MS = 60 * 60 * 1000;

/* ---------------------------------------------------------------- TikTok */

async function syncTikTok(handle: string, known: Map<string, FeedItem>): Promise<FeedItem[]> {
  const res = await fetch(`https://www.tiktok.com/embed/@${handle}`, {
    headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const profile = parseTikTokEmbed(await res.text(), handle);
  const hdr = { referer: "https://www.tiktok.com/", ...(cookie ? { cookie } : {}) };
  const out: FeedItem[] = [];
  let added = 0;
  for (const v of profile.videos) {
    const id = `tiktok:${v.id}`;
    const prev = known.get(id);
    let media = prev?.media ?? [];
    if (!media.length || !media.every((m) => present(m.file) && (!m.poster || present(m.poster)))) {
      if (Date.now() - (state.failed.get(id) ?? 0) < RETRY_FAILED_MS) continue; // would not download recently: leave it an hour
      try {
        if (!v.play) throw new Error("no video address");
        const poster = v.cover ? await save(v.cover, `tt_${v.id}`, "image", hdr).catch(() => undefined) : undefined;
        const file = await save(v.play, `tt_${v.id}`, "video", hdr);
        media = [{ file, poster, video: true }];
        added++;
      } catch (e) {
        state.failed.set(id, Date.now());
        console.log(`[sync] tiktok ${v.id}: not stored (${e instanceof Error ? e.message : String(e)})`);
        continue;
      }
    }
    out.push({ id, source: "tiktok", account: handle, url: `https://www.tiktok.com/@${handle}/video/${v.id}`, date: v.date, caption: v.desc, plays: v.plays, media });
  }
  console.log(`[sync] tiktok @${handle}: ${out.length} videos, ${added} new`);
  return out;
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

async function ig(pathAndQuery: string, token: string): Promise<Record<string, unknown>> {
  const r = await fetch(`${pathAndQuery}${pathAndQuery.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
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

type IgMedia = { id?: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; children?: { data?: IgMedia[] } };

const staticPosts = instagram.posts as { shortcode: string; date: string }[];
const staticCodes = new Set(staticPosts.map((p) => p.shortcode));
/* Only posts from the day of the site's newest hand-picked post onwards are brought in: older ones that were
   left out of the site on purpose stay out. */
const newestStatic = staticPosts.reduce((d, p) => (p.date > d ? p.date : d), "2000-01-01");

async function syncInstagram(acct: (typeof IG_ACCOUNTS)[number], known: Map<string, FeedItem>): Promise<FeedItem[]> {
  const stored = tokenFor(acct.env);
  if (!stored) return [];
  const s = await keepFresh(acct.env, stored);

  const me = await ig(`${IG_API}/me?fields=user_id,username,followers_count,media_count`, s.token).catch(() => ig(`${IG_API}/me?fields=user_id,username`, s.token));
  const username = typeof me.username === "string" ? me.username : acct.env;
  if (typeof me.followers_count === "number") recordLive(acct.figure, me.followers_count);
  if (!acct.posts) {
    console.log(`[sync] instagram @${username}: followers ${me.followers_count ?? "not given"}`);
    return [];
  }

  const fields = (caption: boolean) => `id,${caption ? "caption," : ""}media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}`;
  const list = await ig(`${IG_API}/me/media?limit=20&fields=${fields(true)}`, s.token).catch(() => ig(`${IG_API}/me/media?limit=20&fields=${fields(false)}`, s.token));
  const out: FeedItem[] = [];
  let added = 0;
  for (const p of (Array.isArray(list.data) ? list.data : []) as IgMedia[]) {
    const code = p.permalink?.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];
    if (!code || staticCodes.has(code)) continue; // already part of the site's own set
    const date = (p.timestamp || new Date().toISOString()).slice(0, 10);
    if (date < newestStatic) continue;
    const id = `instagram:${code}`;
    const prev = known.get(id);
    let media = prev?.media ?? [];
    if (!media.length || !media.every((m) => present(m.file) && (!m.poster || present(m.poster)))) {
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
    out.push({ id, source: "instagram", account: username, url: p.permalink!, date, caption: (p.caption || "").trim(), plays: null, media });
  }
  console.log(`[sync] instagram @${username}: followers ${me.followers_count ?? "not given"}, ${out.length} new-to-site posts, ${added} stored this pass`);
  return out;
}

/* ------------------------------------------------------------------ loop */

export async function syncOnce(): Promise<void> {
  if (state.running) return;
  state.running = true;
  try {
    if (!fs.existsSync(DATA_DIR)) return; // no volume (local preview): nothing to keep
    const before = readFeed();
    const known = new Map(before.map((i) => [i.id, i]));
    const fresh: FeedItem[] = [];
    for (const h of TIKTOK_HANDLES) {
      try {
        fresh.push(...(await syncTikTok(h, known)));
      } catch (e) {
        console.log(`[sync] tiktok @${h}: unavailable (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    for (const a of IG_ACCOUNTS) {
      try {
        fresh.push(...(await syncInstagram(a, known)));
      } catch (e) {
        console.log(`[sync] instagram ${a.env}: unavailable (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    for (const i of fresh) known.set(i.id, i); // posts that have dropped off a profile's first page are kept
    const items = [...known.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1)).slice(0, KEEP);
    if (JSON.stringify(items) !== JSON.stringify(before)) writeAtomic(FEED_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), items }));
    state.lastRun = new Date().toISOString();
  } finally {
    state.running = false;
  }
}

/** Starts the ten-minute loop once per server process. */
export function startSync() {
  if (state.timer) return;
  state.timer = setInterval(() => void syncOnce().catch((e) => console.log("[sync] failed", String(e))), EVERY_MS);
  setTimeout(() => void syncOnce().catch((e) => console.log("[sync] failed", String(e))), 4000);
}

export const lastSync = () => state.lastRun;
