/**
 * The underground: artists no public ranking reaches.
 *
 * The rankings only go down to 500,000 monthly listeners, and Wikipedia
 * only has a page for an act once someone has written one. The scenes the
 * venue most wants — UK plugg and drill, US underground rap, the house
 * scenes in Bristol, Manchester, Detroit, New York — live below both.
 *
 * Two routes reach them. Scene lists: files under data/scenes, compiled from
 * scene press and community sources, one artist per line with where the name
 * was seen. And Deezer's related-artist graph: from every listed scene artist
 * with a real following, one step outwards, kept only when the newcomer's own
 * releases are filed under the same chart. Every name on either route is
 * confirmed against Deezer by exact name before it is listed, and sized from
 * its fan count there (see sizing.ts). A name Deezer does not know is not an
 * artist this venue can size, so it is not listed.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import * as deezer from "@/lib/music/deezer";
import { nameKey } from "@/lib/music/name-key";
import { MIN_FANS_TO_SIZE } from "@/lib/music/sizing";
import type { Chart } from "@/lib/sim/roster-data";

export type SceneListing = {
  key: string;
  name: string;
  chart: Chart;
  scene: string;
  city: string | null;
  country: string | null;
  deezerId: number;
  fans: number;
};

/** One file per scene. The chart decides which board the act lists on. */
const FILES: { file: string; chart: Chart; scene: string }[] = [
  { file: "underground_rap_uk.tsv", chart: "rap", scene: "UK underground rap" },
  { file: "underground_rap_us.tsv", chart: "rap", scene: "US underground rap" },
  { file: "underground_house_uk.tsv", chart: "house", scene: "UK underground house" },
  { file: "underground_house_us.tsv", chart: "house", scene: "US underground house" },
];

const SEEDS_VERSION_KEY = "scene-seeds";
/** Only an act with a following of its own is worth walking outwards from. */
const EXPAND_MIN_FANS = 300;
/** Related artists kept per seed, and the ceiling on expansion overall. */
const RELATED_PER_SEED = 8;
const MAX_EXPANDED = 900;
/** Albums read per candidate to decide its chart. */
const ALBUMS_FOR_CHART = 6;

function dataDir(): string {
  return process.env.XCADENCE_DATA_DIR ?? path.join(process.cwd(), "data", "scenes");
}

/**
 * Load the scene files into SceneArtist. Keyed on a hash of the files, so
 * this is a no-op until the files change; a changed file adds names and
 * updates the scene label of existing ones, and never removes a listing.
 */
export async function ensureSceneSeeds(): Promise<number> {
  const dir = dataDir();
  const texts: { meta: (typeof FILES)[number]; text: string }[] = [];
  for (const meta of FILES) {
    try {
      texts.push({ meta, text: await fs.readFile(path.join(dir, meta.file), "utf8") });
    } catch {
      // A scene without a file yet is simply not seeded.
    }
  }
  if (texts.length === 0) return 0;

  const version = createHash("sha256")
    .update(texts.map((t) => `${t.meta.file}\n${t.text}`).join("\n\0\n"))
    .digest("hex")
    .slice(0, 16);
  const have = await prisma.setting.findUnique({ where: { key: SEEDS_VERSION_KEY } });
  if (have?.value === version) return 0;

  let added = 0;
  const now = Date.now();
  for (const { meta, text } of texts) {
    for (const row of parseSceneTsv(text)) {
      const key = nameKey(row.name);
      if (!key) continue;
      const scene = row.subscene ? `${meta.scene} · ${row.subscene}` : meta.scene;
      const existing = await prisma.sceneArtist.findUnique({ where: { key } });
      if (existing) {
        if (existing.source.startsWith("related:")) {
          // A name the walk found first is really a scene-list name.
          await prisma.sceneArtist.update({
            where: { key },
            data: { scene, city: row.city, country: row.country, source: meta.file, sourceUrl: row.sourceUrl, aliases: row.aliases.length ? JSON.stringify(row.aliases) : existing.aliases },
          });
        }
        continue;
      }
      await prisma.sceneArtist.create({
        data: {
          key, name: row.name, chart: meta.chart, scene, city: row.city, country: row.country,
          source: meta.file, sourceUrl: row.sourceUrl,
          aliases: row.aliases.length ? JSON.stringify(row.aliases) : null,
          status: "unverified", expanded: false, addedAt: now,
        },
      });
      added++;
    }
  }
  await prisma.setting.upsert({
    where: { key: SEEDS_VERSION_KEY },
    create: { key: SEEDS_VERSION_KEY, value: version, updatedAt: now },
    update: { value: version, updatedAt: now },
  });
  console.log(`[scenes] seeded ${added} new names from ${texts.length} scene files (version ${version})`);
  return added;
}

type SceneRow = {
  name: string; subscene: string | null; city: string | null; country: string | null;
  sourceUrl: string | null; aliases: string[];
};

/**
 * name ⇥ subscene ⇥ city ⇥ country ⇥ source url ⇥ aliases ("a; b"). No
 * header; a line starting with # is a comment. Anything malformed is skipped.
 */
export function parseSceneTsv(text: string): SceneRow[] {
  const out: SceneRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const cols = line.split("\t").map((c) => c.trim());
    const name = cols[0];
    if (!name || name.length > 80) continue;
    const country = (cols[3] ?? "").toUpperCase();
    out.push({
      name,
      subscene: cols[1] ? cols[1].slice(0, 40).toLowerCase() : null,
      city: cols[2] ? cols[2].slice(0, 60) : null,
      country: /^[A-Z]{2}$/.test(country) ? country : null,
      sourceUrl: cols[4] && /^https?:\/\//.test(cols[4]) ? cols[4].slice(0, 300) : null,
      aliases: (cols[5] ?? "")
        .split(/;|\|/)
        .map((a) => a.trim())
        .filter((a) => a && a.length <= 80 && nameKey(a) !== nameKey(name)),
    });
  }
  return out;
}

/**
 * Confirm unverified names against Deezer, oldest first, until the budget
 * runs out. A name is matched only on an exact normalised match (or one of
 * its listed aliases) whose own releases sit on the scene's chart; anything
 * looser would attach a stranger's catalogue to a listing.
 */
export async function resolveSceneArtists(budgetMs: number): Promise<{ matched: number; nomatch: number; remaining: number }> {
  const deadline = Date.now() + budgetMs;
  let matched = 0, nomatch = 0;
  const pending = await prisma.sceneArtist.findMany({
    where: { status: "unverified" },
    orderBy: { addedAt: "asc" },
    take: 400,
  });
  let i = 0;
  for (; i < pending.length && Date.now() < deadline; i++) {
    const row = pending[i];
    const aliases = safeList(row.aliases);
    const hit = await deezer.resolveArtistOnChart(row.name, aliases, row.chart as Chart);
    const now = Date.now();
    if (hit) {
      await prisma.sceneArtist.update({
        where: { key: row.key },
        data: { status: "matched", deezerId: hit.artist.id, fans: hit.artist.nb_fan ?? 0, resolvedAt: now },
      });
      matched++;
    } else {
      await prisma.sceneArtist.update({ where: { key: row.key }, data: { status: "nomatch", resolvedAt: now } });
      nomatch++;
    }
  }
  const remaining = (await prisma.sceneArtist.count({ where: { status: "unverified" } }));
  if (matched + nomatch > 0) console.log(`[scenes] resolved ${matched + nomatch} names on Deezer: ${matched} matched, ${nomatch} unknown, ${remaining} still to check`);
  return { matched, nomatch, remaining };
}

/**
 * One step outwards along Deezer's related artists from every matched scene
 * artist with a following, keeping newcomers whose own albums are filed under
 * the scene's chart. Bounded per call by time and overall by MAX_EXPANDED.
 */
export async function expandScenes(budgetMs: number): Promise<{ added: number; remaining: number }> {
  const deadline = Date.now() + budgetMs;
  const expandedSoFar = await prisma.sceneArtist.count({ where: { source: { startsWith: "related:" } } });
  if (expandedSoFar >= MAX_EXPANDED) return { added: 0, remaining: 0 };

  const seeds = await prisma.sceneArtist.findMany({
    where: { status: "matched", expanded: false, fans: { gte: EXPAND_MIN_FANS }, deezerId: { not: null } },
    orderBy: { fans: "desc" },
    take: 60,
  });
  // Names the venue already knows, under any route.
  const known = new Set<string>();
  for (const r of await prisma.sceneArtist.findMany({ select: { key: true } })) known.add(r.key);
  for (const r of await prisma.rosterCandidate.findMany({ select: { key: true } })) known.add(r.key);
  for (const r of await prisma.artist.findMany({ select: { name: true } })) known.add(nameKey(r.name));

  let added = 0;
  let room = MAX_EXPANDED - expandedSoFar;
  for (const seed of seeds) {
    if (Date.now() >= deadline || room <= 0) break;
    const related = await deezer.getRelated(seed.deezerId!, 20);
    let kept = 0;
    for (const rel of related) {
      if (kept >= RELATED_PER_SEED || room <= 0 || Date.now() >= deadline) break;
      const key = nameKey(rel.name);
      if (!key || known.has(key)) continue;
      if ((rel.nb_fan ?? 0) < MIN_FANS_TO_SIZE) continue;
      const albums = await deezer.getAlbums(rel.id, ALBUMS_FOR_CHART);
      const chart = deezer.chartFromAlbums(albums);
      // Rap scenes take R&B neighbours; house scenes take house only.
      const ok = seed.chart === "rap" ? chart === "rap" || chart === "rnb" : chart === seed.chart;
      if (!ok) continue;
      known.add(key);
      await prisma.sceneArtist.create({
        data: {
          key, name: rel.name, chart: seed.chart,
          // The walk cannot tell where an act is from, so it carries no country.
          scene: seed.chart === "rap" ? "underground rap" : "underground house",
          city: null, country: null,
          source: `related:${seed.deezerId}`, sourceUrl: rel.link ?? null, aliases: null,
          deezerId: rel.id, fans: rel.nb_fan ?? 0,
          status: "matched", expanded: false, addedAt: Date.now(), resolvedAt: Date.now(),
        },
      });
      kept++;
      added++;
      room--;
    }
    await prisma.sceneArtist.update({ where: { key: seed.key }, data: { expanded: true } });
  }
  const remaining = await prisma.sceneArtist.count({
    where: { status: "matched", expanded: false, fans: { gte: EXPAND_MIN_FANS } },
  });
  if (added > 0 || seeds.length > 0) console.log(`[scenes] walked ${seeds.length} seeds, kept ${added} related artists (${remaining} seeds still to walk, ${Math.max(0, room)} places left)`);
  return { added, remaining: room <= 0 ? 0 : remaining };
}

/** Scene artists Deezer has confirmed, for the roster sync. */
export async function loadSceneListings(): Promise<SceneListing[]> {
  const rows = await prisma.sceneArtist.findMany({ where: { status: "matched", deezerId: { not: null } } });
  return rows.map((r) => ({
    key: r.key, name: r.name, chart: r.chart as Chart, scene: r.scene,
    city: r.city, country: r.country, deezerId: r.deezerId!, fans: r.fans ?? 0,
  }));
}

function safeList(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
