import fs from "node:fs";
import path from "node:path";
import socials from "@/content/socials.json";

/* The follower and view figures the site shows.
   The sync loop (lib/feed.ts) reads them every few minutes and hands them over through recordLive. Each read is
   also kept on the volume, so a restart shows the last known figures straight away instead of an older snapshot.
   For each figure the newest of these is shown: the latest read, figures pushed to the volume by hand
   (POST /api/stats), and the snapshot committed in content/socials.json. */

const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const DATA_DIR = path.dirname(MEDIA_DIR);
export const PUSHED_FILE = path.join(DATA_DIR, "stats.json");
const LIVE_FILE = path.join(DATA_DIR, "live.json");
/** A read newer than this is shown as live; an older one is shown with its date. */
const LIVE_FOR_MS = 25 * 60 * 1000;

export type Source = "live" | "last" | "pushed" | "snapshot";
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
/* Follower counts move slowly, so a read far from the last known one is treated as a misread.
   View totals are a sum over posts and can fall a long way when a post is deleted, so they are taken as read. */
const SLOW: Figure[] = ["mm", "ig", "prod", "ttFollowers"];

// Kept on globalThis so the sync loop and the route handlers share one set of figures even when bundled apart.
type State = { live: Map<Figure, Read>; loaded: boolean; saving: ReturnType<typeof setTimeout> | null };
const g = globalThis as unknown as { __liveFigures?: State };
const state = (g.__liveFigures ??= { live: new Map(), loaded: false, saving: null });

function load() {
  if (state.loaded) return;
  state.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(LIVE_FILE, "utf8")) as Record<string, Read>;
    for (const k of FIGURES) {
      const r = j?.[k];
      if (r && Number.isFinite(r.value) && r.value >= 0 && Number.isFinite(r.at) && !state.live.has(k)) state.live.set(k, { value: r.value, at: r.at });
    }
  } catch {
    // Nothing kept yet.
  }
}

function saveSoon() {
  if (state.saving) return;
  state.saving = setTimeout(() => {
    state.saving = null;
    try {
      if (!fs.existsSync(DATA_DIR)) return; // no volume (local preview)
      const tmp = `${LIVE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(state.live)));
      fs.renameSync(tmp, LIVE_FILE);
    } catch {
      // The figures stay in memory; the next read tries again.
    }
  }, 1500);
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

/** A figure read just now by the sync loop. Returns false if it was not believed. */
export function recordLive(figure: Figure, value: number): boolean {
  load();
  if (!Number.isFinite(value) || value < 0) return false;
  const v = Math.round(value);
  if (SLOW.includes(figure)) {
    const known = state.live.get(figure)?.value ?? readPushed()?.figures[figure] ?? SNAPSHOT[figure];
    if (known > 0 && (v < known * 0.4 || v > known * 8)) {
      console.log(`[live] ${figure}=${v} is far from the last known ${known}: not used`);
      return false;
    }
  }
  state.live.set(figure, { value: v, at: Date.now() });
  saveSoon();
  return true;
}

export async function getLiveStats(): Promise<LiveStats> {
  load();
  const now = Date.now();
  const pushed = readPushed();
  const get = (figure: Figure): { value: number; source: Source; asOf: string } => {
    let best: { value: number; source: Source; asOf: string } = { value: SNAPSHOT[figure], source: "snapshot", asOf: socials.capturedAt };
    const p = pushed?.figures[figure];
    if (typeof p === "number" && pushed!.capturedAt >= best.asOf.slice(0, 10)) best = { value: p, source: "pushed", asOf: pushed!.capturedAt };
    const l = state.live.get(figure);
    if (l) {
      const asOf = new Date(l.at).toISOString();
      if (now - l.at < LIVE_FOR_MS) best = { value: l.value, source: "live", asOf };
      else if (asOf.slice(0, 10) >= best.asOf.slice(0, 10)) best = { value: l.value, source: "last", asOf };
    }
    return best;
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
