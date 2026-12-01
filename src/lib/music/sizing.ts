/**
 * Sizing an artist the public rankings do not reach.
 *
 * The rankings stop at 500,000 monthly listeners. Below that the one figure
 * available for any act is its Deezer fan count, which is a different thing
 * on a different service — but the two move together, and a few hundred
 * artists appear in both. A straight line through them in log space turns a
 * fan count into a listener-equivalent, which is what the market anchors to.
 *
 * The fit is recomputed weekly from a fresh sample and kept in Settings. It
 * is an estimate and the artist page says so.
 */
import { prisma } from "@/lib/db";
import * as deezer from "@/lib/music/deezer";
import { PUBLIC_THRESHOLD } from "@/lib/music/listeners";

export type FanFit = {
  /** ln(listeners) = a + b · ln(fans) */
  a: number;
  b: number;
  /** Points the line was fitted through, and how well. */
  n: number;
  r2: number;
  fittedAt: number;
  /** True when the fit fell back to the prior because the sample was too thin. */
  prior: boolean;
};

const KEY = "fan-fit";
const STALE_MS = 7 * 24 * 3600 * 1000;
/** Artists sampled from the rankings, spread across the whole rank range. */
const SAMPLE = 240;
const MIN_POINTS = 60;
/** Without a usable fit: a fan is worth about this many monthly listeners. */
const PRIOR: FanFit = { a: Math.log(18), b: 1, n: 0, r2: 0, fittedAt: 0, prior: true };
/** Below this many fans the figure is noise, and the size is generated instead. */
export const MIN_FANS_TO_SIZE = 30;

export async function loadFanFit(): Promise<FanFit | null> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as FanFit;
  } catch {
    return null;
  }
}

/** Refit when there is no fit or it is a week old. Never throws. */
export async function ensureFanFit(): Promise<FanFit> {
  try {
    const have = await loadFanFit();
    if (have && Date.now() - have.fittedAt < STALE_MS && !have.prior) return have;
    const fit = await fitFromRankings();
    await prisma.setting.upsert({
      where: { key: KEY },
      create: { key: KEY, value: JSON.stringify(fit), updatedAt: Date.now() },
      update: { value: JSON.stringify(fit), updatedAt: Date.now() },
    });
    console.log(
      `[sizing] fan fit ${fit.prior ? "fell back to the prior" : "refitted"}: ln L = ${fit.a.toFixed(2)} + ${fit.b.toFixed(2)} ln F, n=${fit.n}, r²=${fit.r2.toFixed(2)}`,
    );
    return fit;
  } catch (e) {
    console.error("[sizing] fit failed", e);
    return (await loadFanFit().catch(() => null)) ?? PRIOR;
  }
}

async function fitFromRankings(): Promise<FanFit> {
  const rows = (await prisma.$queryRawUnsafe(
    `SELECT "name", "listeners", "rank" FROM "StreamingFigure" ORDER BY "rank" ASC`,
  )) as { name: string; listeners: number; rank: number }[];
  if (rows.length < 1000) return { ...PRIOR, fittedAt: Date.now() };

  // Every k-th artist by rank, so the line is pulled by the whole range and
  // not just the top of it.
  const step = Math.max(1, Math.floor(rows.length / SAMPLE));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < rows.length; i += step) {
    const r = rows[i];
    const hit = await deezer.resolveArtist(r.name);
    const fans = hit?.nb_fan ?? 0;
    if (fans < MIN_FANS_TO_SIZE || !(r.listeners > 0)) continue;
    xs.push(Math.log(fans));
    ys.push(Math.log(Number(r.listeners)));
  }
  const n = xs.length;
  if (n < MIN_POINTS) return { ...PRIOR, n, fittedAt: Date.now() };

  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const b = sxx > 0 ? sxy / sxx : 1;
  const a = my - b * mx;
  const r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  // A slope outside this range means the sample is broken, not the world.
  if (!(b > 0.4 && b < 1.8) || r2 < 0.2) return { ...PRIOR, n, r2, fittedAt: Date.now() };
  return { a, b, n, r2, fittedAt: Date.now(), prior: false };
}

/**
 * Listener-equivalent for a fan count. Capped just under the rankings'
 * floor: an artist above it would be in the rankings and sized from there.
 */
export function fansToListeners(fit: FanFit, fans: number): number {
  const est = Math.exp(fit.a + fit.b * Math.log(Math.max(1, fans)));
  return Math.round(Math.min(PUBLIC_THRESHOLD * 0.97, Math.max(1_000, est)));
}
