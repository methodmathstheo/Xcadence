import fs from "node:fs";
import path from "node:path";
import socials from "@/content/socials.json";

/* Live public figures, read by the server and cached.
   For each account the order of trust is: a live read of its public page, then the last figures pushed
   to the volume (POST /api/stats), then the snapshot committed in content/socials.json. */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FRESH_MS = 15 * 60 * 1000; // a good read is served for this long before a background refresh
const RETRY_MS = 6 * 60 * 60 * 1000; // a source that refuses is left alone for this long
const STALE_MS = 24 * 60 * 60 * 1000; // a live read older than this no longer counts as live
const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
export const PUSHED_FILE = path.join(path.dirname(MEDIA_DIR), "stats.json");

export type Source = "live" | "pushed" | "snapshot";
export type Entry = { value: number; extraValue: number | null; source: Source; asOf: string };
export type LiveStats = { checkedAt: string; values: Record<string, Entry>; totals: { followers: number; views: number } };

/** The numbers behind the Follow section. */
export const FIGURES = ["mm", "ig", "prod", "prodReelViews", "ttViews", "ttFollowers"] as const;
export type Figure = (typeof FIGURES)[number];
type Read = { value: number; at: number };

const platform = (id: string) => socials.platforms.find((p) => p.id === id)!;
const SNAPSHOT: Record<Figure, number> = {
  mm: platform("mm").value ?? 0,
  ig: platform("ig").value ?? 0,
  prod: platform("prod").value ?? 0,
  prodReelViews: platform("prod").extraValue ?? 0,
  ttViews: platform("tt").value ?? 0,
  ttFollowers: platform("tt").extraValue ?? 0,
};

async function page(url: string): Promise<string> {
  const r = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9", accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/** TikTok's public embed page for a profile: follower count and the play count of each listed video. */
async function tiktok(handle: string): Promise<Partial<Record<Figure, number>>> {
  const html = await page(`https://www.tiktok.com/embed/@${handle}`);
  const followers = html.match(/"followerCount"\s*:\s*"?(\d+)/);
  const plays = new Map<string, number>();
  for (const m of html.matchAll(/"playCount"\s*:\s*"?(\d+)/g)) {
    // Key each count by the video id nearest before it, so a page that repeats its data is not counted twice.
    const before = html.slice(Math.max(0, m.index - 2500), m.index);
    const ids = [...before.matchAll(/"id"\s*:\s*"(\d{15,22})"/g)];
    plays.set(ids.length ? ids[ids.length - 1][1] : `at${m.index}`, Number(m[1]));
  }
  if (!followers || plays.size === 0) throw new Error("no figures in the page");
  return { ttFollowers: Number(followers[1]), ttViews: [...plays.values()].reduce((a, b) => a + b, 0) };
}

/** Instagram's public embed page for a profile: follower count. */
async function instagram(handle: string, figure: Figure): Promise<Partial<Record<Figure, number>>> {
  const html = await page(`https://www.instagram.com/${handle}/embed/`);
  const m = html.match(/edge_followed_by\\*"\s*:\s*\{\\*"count\\*"\s*:\s*(\d+)/);
  if (!m) throw new Error("no follower count in the page");
  return { [figure]: Number(m[1]) };
}

const SOURCES: Record<string, () => Promise<Partial<Record<Figure, number>>>> = {
  "tiktok @theoelwell": () => tiktok("theoelwell"),
  "instagram @methodmaths": () => instagram("methodmaths", "mm"),
  "instagram @theoelwell": () => instagram("theoelwell", "ig"),
  "instagram @prodtagyourit": () => instagram("prodtagyourit", "prod"),
};

// Kept on globalThis so the start-up read and the route handlers share one cache even when bundled apart.
type State = { live: Map<Figure, Read>; lastTry: Map<string, { at: number; ok: boolean }>; inflight: Map<string, Promise<void>> };
const g = globalThis as unknown as { __liveStats?: State };
const { live, lastTry, inflight } = (g.__liveStats ??= { live: new Map(), lastTry: new Map(), inflight: new Map() });

/** A live figure is only believed if it is in the same range as the last known one. */
const plausible = (figure: Figure, v: number) => {
  const known = live.get(figure)?.value ?? readPushed()?.figures[figure] ?? SNAPSHOT[figure];
  return Number.isFinite(v) && v > 0 && (known === 0 || (v >= known * 0.4 && v <= known * 8));
};

function refresh(name: string): Promise<void> {
  const running = inflight.get(name);
  if (running) return running;
  const job = SOURCES[name]()
    .then((figures) => {
      const got: string[] = [];
      for (const [k, v] of Object.entries(figures) as [Figure, number][]) {
        if (!plausible(k, v)) throw new Error(`${k}=${v} is out of range`);
        live.set(k, { value: v, at: Date.now() });
        got.push(`${k}=${v}`);
      }
      lastTry.set(name, { at: Date.now(), ok: true });
      console.log(`[live] ${name}: ok ${got.join(" ")}`);
    })
    .catch((e) => {
      lastTry.set(name, { at: Date.now(), ok: false });
      console.log(`[live] ${name}: unavailable (${e instanceof Error ? e.message : String(e)})`);
    })
    .finally(() => {
      inflight.delete(name);
    });
  inflight.set(name, job);
  return job;
}

type Pushed = { capturedAt: string; figures: Partial<Record<Figure, number>> };
function readPushed(): Pushed | null {
  try {
    const j = JSON.parse(fs.readFileSync(PUSHED_FILE, "utf8"));
    return j && typeof j.capturedAt === "string" && j.figures ? (j as Pushed) : null;
  } catch {
    return null;
  }
}

export async function getLiveStats(): Promise<LiveStats> {
  const now = Date.now();
  const first: Promise<void>[] = [];
  for (const name of Object.keys(SOURCES)) {
    const t = lastTry.get(name);
    if (!t) first.push(refresh(name)); // never tried: wait for it once
    else if (now - t.at > (t.ok ? FRESH_MS : RETRY_MS)) void refresh(name); // due: refresh behind this response
  }
  if (first.length) await Promise.all(first);

  const pushed = readPushed();
  const get = (figure: Figure): { value: number; source: Source; asOf: string } => {
    const l = live.get(figure);
    if (l && now - l.at < STALE_MS) return { value: l.value, source: "live", asOf: new Date(l.at).toISOString() };
    const p = pushed?.figures[figure];
    if (typeof p === "number" && pushed!.capturedAt >= socials.capturedAt) return { value: p, source: "pushed", asOf: pushed!.capturedAt };
    return { value: SNAPSHOT[figure], source: "snapshot", asOf: socials.capturedAt };
  };

  const f = Object.fromEntries(FIGURES.map((k) => [k, get(k)])) as Record<Figure, ReturnType<typeof get>>;
  const entry = (main: Figure, extra?: Figure): Entry => ({ value: f[main].value, extraValue: extra ? f[extra].value : null, source: f[main].source, asOf: f[main].asOf });
  return {
    checkedAt: new Date(now).toISOString(),
    values: { mm: entry("mm"), ig: entry("ig"), tt: entry("ttViews", "ttFollowers"), prod: entry("prod", "prodReelViews") },
    totals: {
      followers: f.mm.value + f.ig.value + f.prod.value + f.ttFollowers.value,
      views: f.ttViews.value + f.prodReelViews.value,
    },
  };
}
