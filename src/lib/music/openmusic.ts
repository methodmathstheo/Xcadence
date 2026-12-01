/**
 * Real artist data from open sources — no API keys, no account, no quota.
 *
 *   MusicBrainz       artist identity and the release catalogue (CC0 data)
 *   Cover Art Archive sleeve images for those releases
 *   Wikipedia REST    biography extract and a freely-licensed photograph
 *
 * This exists because the roster is real people and the alternative to real
 * data is invented data, which is not an alternative at all. Nothing here is
 * generated: if a lookup fails the field stays empty and the UI says so.
 *
 * MusicBrainz asks for one request per second and a User-Agent that identifies
 * the application. Both are honoured below — `throttle()` serialises every
 * call through a single promise chain, so concurrent callers queue rather than
 * burst.
 */

import { SKIP_MB_LOOKUP, UK_ACTS, WIKI_TITLES } from "@/lib/sim/names";
import * as deezer from "@/lib/music/deezer";

const UA = "xcadence/0.1 ( royalty-exchange-simulation; local use )";
const MB = "https://musicbrainz.org/ws/2";
const WIKI = "https://en.wikipedia.org/api/rest_v1";
const CAA = "https://coverartarchive.org";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

/** MusicBrainz rate limit: one request per second, sustained. */
const MB_INTERVAL_MS = 1250;
/** Attempts per request before giving up on a transient failure. */
const MAX_ATTEMPTS = 3;

let chain: Promise<unknown> = Promise.resolve();

function throttle<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    const result = await fn();
    await new Promise((r) => setTimeout(r, MB_INTERVAL_MS));
    return result;
  });
  // Keep the chain alive even when one link rejects.
  chain = next.catch(() => undefined);
  return next;
}

/**
 * Fetch JSON, retrying transient failures.
 *
 * MusicBrainz answers a sustained crawl with 503 "the web server is currently
 * busy" even inside its published rate limit. A single attempt treated that as
 * "this artist has no genres" and cached the blank permanently — which is how
 * Kendrick Lamar ended up with no genre while MusicBrainz held five for him.
 *
 * Returns null for a failed request, distinct from a successful request whose
 * payload is empty. Callers depend on that difference to decide whether a
 * result is worth caching.
 */
async function getJson<T>(url: string): Promise<T | null> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        cache: "no-store",
      });
      if (res.ok) return (await res.json()) as T;
      // 503 busy and 429 rate-limited are worth waiting out; anything else
      // (404, 400) will not improve on a retry.
      if (res.status !== 503 && res.status !== 429) return null;
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 1500 * attempt * attempt));
      }
    } catch {
      if (attempt >= MAX_ATTEMPTS) return null;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  return null;
}

export interface OpenRelease {
  title: string;
  type: string;
  year: number | null;
  date: string | null;
  mbid: string;
  coverUrl: string | null;
}

export interface OpenTrack {
  title: string;
  link: string;
  durationSec: number;
  /** Deezer's own popularity rank for the track; higher is more played. */
  rank: number | null;
  coverUrl: string | null;
}

export interface OpenProfile {
  /** Which catalogue the identity came from. */
  source: "deezer" | "musicbrainz" | null;
  deezerId: number | null;
  deezerUrl: string | null;
  /** Deezer fan count, the one audience figure available for any size of act. */
  fans: number | null;
  topTracks: OpenTrack[];
  mbid: string | null;
  /**
   * Real genre tags, most-attested first. Empty where a source answered and had
   * none; null where every lookup failed, so the caller can retry rather than
   * cache a blank.
   */
  genres: string[] | null;
  disambiguation: string | null;
  area: string | null;
  beginYear: number | null;
  /** Wikipedia extract, a few sentences. */
  bio: string | null;
  bioUrl: string | null;
  photoUrl: string | null;
  releases: OpenRelease[];
  found: boolean;
}

/**
 * Resolve a name to a MusicBrainz artist.
 *
 * Accepts a hit only on an exact normalised name match. MusicBrainz will
 * cheerfully return a tribute act or an unrelated act with a similar name, and
 * attaching the wrong person's catalogue to a row is worse than an empty one.
 */
async function findMbArtist(name: string, country?: string | null) {
  if (SKIP_MB_LOOKUP.has(name)) return null;
  const home = country ?? (UK_ACTS.has(name) ? "GB" : "US");
  const url =
    `${MB}/artist?query=${encodeURIComponent(`artist:"${name}"`)}` +
    `&fmt=json&limit=5`;
  const data = await throttle(() =>
    getJson<{
      artists?: {
        id: string; name: string; score: number; country?: string;
        disambiguation?: string;
        area?: { name: string };
        "life-span"?: { begin?: string };
        type?: string;
      }[];
    }>(url),
  );
  if (!data?.artists?.length) return null;

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const target = norm(name);
  const exact = data.artists.filter((a) => norm(a.name) === target);
  if (exact.length === 0) return null;

  // Where several artists share a name, prefer the act's home country (US
  // unless the roster marks it as a UK act), then the best score.
  exact.sort((a, b) => {
    const ac = a.country === home ? 1 : 0;
    const bc = b.country === home ? 1 : 0;
    if (ac !== bc) return bc - ac;
    return (b.score ?? 0) - (a.score ?? 0);
  });
  return exact[0];
}

/** Album, EP and single release groups, newest first. */
async function fetchReleases(mbid: string): Promise<OpenRelease[]> {
  const url =
    `${MB}/release-group?artist=${mbid}` +
    `&type=album|ep|single&fmt=json&limit=100`;
  const data = await throttle(() =>
    getJson<{
      "release-groups"?: {
        id: string; title: string; "primary-type"?: string;
        "first-release-date"?: string;
        "secondary-types"?: string[];
      }[];
    }>(url),
  );
  if (!data?.["release-groups"]) return [];

  const seen = new Set<string>();
  const out: OpenRelease[] = [];
  for (const rg of data["release-groups"]) {
    // Skip compilations, live records and remix packages: they clutter a
    // discography without telling you anything about the artist's output.
    const secondary = rg["secondary-types"] ?? [];
    if (secondary.length > 0) continue;

    const key = rg.title.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);

    const date = rg["first-release-date"] ?? null;
    out.push({
      title: rg.title,
      type: (rg["primary-type"] ?? "release").toLowerCase(),
      year: date ? Number(date.slice(0, 4)) || null : null,
      date,
      mbid: rg.id,
      // Served straight from the Cover Art Archive; a missing sleeve 404s and
      // the <img> falls back to a generated gradient.
      coverUrl: `${CAA}/release-group/${rg.id}/front-250`,
    });
  }

  out.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  return out.slice(0, 48);
}

/**
 * Genres, from MusicBrainz where the community has tagged the artist.
 *
 * Coverage is good but partial — Kendrick Lamar carries "conscious hip hop",
 * "jazz rap" and "west coast hip hop"; SZA carries nothing at all. Ordered by
 * vote count so the most-attested tag leads.
 */
async function fetchMbGenres(mbid: string): Promise<string[] | null> {
  const data = await throttle(() =>
    getJson<{ genres?: { name: string; count: number }[] }>(
      `${MB}/artist/${mbid}?inc=genres&fmt=json`,
    ),
  );
  if (data === null) return null; // request failed; not "no genres"
  return (data.genres ?? [])
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .map((g) => g.name);
}

/**
 * Wikidata "genre" (P136), used only where MusicBrainz has no tags.
 *
 * Two calls: the artist's claims, then one batched label lookup for whatever
 * entity ids come back. Not on the MusicBrainz throttle — different service.
 */
async function fetchWikidataGenres(title: string): Promise<string[] | null> {
  const claims = await getJson<{
    entities?: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: { id?: string } } } }[]> }>;
  }>(
    `${WIKIDATA}?action=wbgetentities&sites=enwiki&titles=${encodeURIComponent(title)}` +
      `&props=claims&format=json&origin=*`,
  );
  if (claims === null) return null;
  if (!claims.entities) return [];

  const ids: string[] = [];
  for (const [qid, entity] of Object.entries(claims.entities)) {
    if (qid.startsWith("-")) continue; // no such entity
    for (const c of entity.claims?.P136 ?? []) {
      const id = c.mainsnak?.datavalue?.value?.id;
      if (id) ids.push(id);
    }
  }
  if (ids.length === 0) return [];

  const labels = await getJson<{
    entities?: Record<string, { labels?: { en?: { value?: string } } }>;
  }>(
    `${WIKIDATA}?action=wbgetentities&ids=${ids.slice(0, 8).join("|")}` +
      `&props=labels&languages=en&format=json&origin=*`,
  );
  if (labels === null) return null;
  if (!labels.entities) return [];

  // Preserve the order the claims came back in rather than object key order.
  return ids
    .slice(0, 8)
    .map((id) => labels.entities?.[id]?.labels?.en?.value)
    .filter((v): v is string => Boolean(v));
}

/**
 * Wikipedia titles for roster names whose bare title is a different subject:
 * a common word, a company or another person. A wrong guess here 404s and
 * leaves the biography empty, which is the safe failure; the bare name could
 * attach the wrong subject entirely.
 */
const WIKI_TITLE: Record<string, string> = {
  "Dave": "Dave (rapper)",
  "Disclosure": "Disclosure (band)",
  "Bicep": "Bicep (duo)",
  "FISHER": "Fisher (musician)",
  "MK": "Marc Kinchen",
  "67": "67 (group)",
  "Prospa": "Prospa (duo)",
  "Nines": "Nines (rapper)",
  "Fredo": "Fredo (rapper)",
  "LD": "LD (rapper)",
  "Lelo": "Lelo (rapper)",
  "Pluto": "Pluto (rapper)",
  "Notion": "Notion (DJ)",
  "Nala": "Nala (DJ)",
  "Westend": "Westend (DJ)",
  "Riton": "Riton (musician)",
};

/** Wikipedia summary: biography extract plus a freely-licensed photograph. */
async function fetchWiki(name: string, wikiTitle?: string | null) {
  const title = encodeURIComponent((wikiTitle ?? WIKI_TITLE[name] ?? WIKI_TITLES[name] ?? name).replace(/\s+/g, "_"));
  const data = await getJson<{
    extract?: string;
    type?: string;
    thumbnail?: { source: string };
    originalimage?: { source: string };
    content_urls?: { desktop?: { page?: string } };
  }>(`${WIKI}/page/summary/${title}`);

  if (!data || data.type === "disambiguation" || !data.extract) return null;
  return {
    bio: data.extract,
    bioUrl: data.content_urls?.desktop?.page ?? null,
    photoUrl: data.thumbnail?.source ?? data.originalimage?.source ?? null,
  };
}

/** Everything known about one real artist, from open sources. */
function earliestYear(releases: OpenRelease[]): number | null {
  const years = releases.map((r) => r.year).filter((y): y is number => typeof y === "number" && y > 1900);
  return years.length ? Math.min(...years) : null;
}

/** Hints stored with discovered listings: the article title and home country. */
export type LookupHints = {
  wikiTitle?: string | null;
  country?: string | null;
  /** Already resolved: skip the search and read the artist directly. */
  deezerId?: number | null;
  /** Other spellings to accept when resolving by name. */
  aliases?: string[];
};

export async function fetchOpenProfile(name: string, hints: LookupHints = {}): Promise<OpenProfile> {
  // Deezer first: it answers for any act with a release, with a picture,
  // catalogue, top tracks and a fan count, in a fraction of the time
  // MusicBrainz takes under its one-request-a-second limit. MusicBrainz is
  // consulted only where Deezer has no exact match. Wikipedia supplies the
  // biography either way; a Deezer page has none.
  const [dz, wiki] = await Promise.all([
    hints.deezerId ? deezer.getArtist(hints.deezerId) : deezer.resolveArtist(name, hints.aliases ?? []),
    fetchWiki(name, hints.wikiTitle),
  ]);

  if (dz) {
    const [albums, top] = await Promise.all([deezer.getAlbums(dz.id, 30), deezer.getTopTracks(dz.id, 8)]);
    const releases: OpenRelease[] = albums
      .filter((a) => a.record_type !== "compilation")
      .map((a) => ({
        title: a.title,
        type: (a.record_type ?? "album").toLowerCase(),
        year: a.release_date ? Number(a.release_date.slice(0, 4)) || null : null,
        date: a.release_date ?? null,
        mbid: `deezer:${a.id}`,
        coverUrl: a.cover_medium ?? null,
      }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
    const chart = deezer.chartFromAlbums(albums);
    // Genres: Deezer tags albums, not artists, and only at the top level.
    // Wikidata is tried first for the finer tags a biography carries; the
    // album-level label is the fallback so the field is never left empty
    // when Deezer answered.
    const wd = await fetchWikidataGenres(name);
    const genres =
      wd && wd.length > 0
        ? wd
        : chart === "rap" ? ["hip hop"] : chart === "rnb" ? ["r&b"] : chart === "house" ? ["house"] : [];
    return {
      source: "deezer",
      deezerId: dz.id,
      deezerUrl: dz.link ?? null,
      fans: typeof dz.nb_fan === "number" ? dz.nb_fan : null,
      topTracks: top.map((t) => ({
        title: t.title_short ?? t.title,
        link: t.link,
        durationSec: t.duration,
        rank: typeof t.rank === "number" ? t.rank : null,
        coverUrl: t.album?.cover_medium ?? null,
      })),
      mbid: null,
      genres,
      disambiguation: null,
      area: hints.country ?? null,
      beginYear: earliestYear(releases),
      bio: wiki?.bio ?? null,
      bioUrl: wiki?.bioUrl ?? null,
      photoUrl: dz.picture_xl ?? dz.picture_big ?? dz.picture_medium ?? wiki?.photoUrl ?? null,
      releases,
      found: true,
    };
  }

  const mb = await findMbArtist(name, hints.country);
  const releases = mb ? await fetchReleases(mb.id) : [];

  // MusicBrainz first, Wikidata where it has nothing. If both fail outright the
  // result is null and the profile is left incomplete for the next pass.
  const mbGenres = mb ? await fetchMbGenres(mb.id) : [];
  let genres: string[] | null = mbGenres;
  if (mbGenres === null || mbGenres.length === 0) {
    const wd = await fetchWikidataGenres(name);
    if (wd && wd.length > 0) genres = wd;
    else if (mbGenres === null && wd === null) genres = null;
    else genres = mbGenres ?? wd ?? [];
  }

  return {
    source: mb ? "musicbrainz" : null,
    deezerId: null,
    deezerUrl: null,
    fans: null,
    topTracks: [],
    mbid: mb?.id ?? null,
    genres,
    disambiguation: mb?.disambiguation ?? null,
    area: mb?.area?.name ?? mb?.country ?? null,
    beginYear: mb?.["life-span"]?.begin
      ? Number(mb["life-span"]!.begin!.slice(0, 4)) || null
      : null,
    bio: wiki?.bio ?? null,
    bioUrl: wiki?.bioUrl ?? null,
    photoUrl: wiki?.photoUrl ?? null,
    releases,
    found: Boolean(mb || wiki),
  };
}
