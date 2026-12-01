/**
 * Deezer's public catalogue API.
 *
 * Keyless and open: no registration, no token, and (unlike Spotify's API
 * since 2026) it still answers for any artist with a release, however small,
 * with a fan count, pictures, top tracks, albums and related artists. That
 * last one is what lets the venue find the underground: start from a known
 * act and walk outwards.
 *
 * Deezer's developer FAQ allows storing names and figures; images may not be
 * stored, and are not — only their URLs, which the browser fetches from
 * Deezer's CDN like any hotlinked picture. The quota is roughly fifty
 * requests per five seconds per address; this client stays well under it.
 */

import { nameKey } from "@/lib/music/name-key";

const API = "https://api.deezer.com";
const UA = "xcadence/0.2 (+https://www.xcadencemusic.ai; royalty-exchange simulation)";

/** Requests are spaced to this, so bursts never reach the quota. */
const MIN_GAP_MS = 140;
let chain: Promise<unknown> = Promise.resolve();
let lastAt = 0;

function paced<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const wait = lastAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    return fn();
  };
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
}

type DeezerError = { error?: { type?: string; message?: string; code?: number } };

async function getJson<T>(path: string): Promise<T | null> {
  return paced(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${API}${path}`, {
          headers: { "User-Agent": UA, Accept: "application/json" },
          signal: AbortSignal.timeout(15_000),
        });
        if (res.status === 429 || res.status >= 500) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        if (!res.ok) return null;
        const body = (await res.json()) as T & DeezerError;
        if (body && typeof body === "object" && "error" in body && body.error) {
          // Quota exceeded comes back as a 200 with an error object.
          if (body.error.code === 4) {
            await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
            continue;
          }
          return null;
        }
        return body;
      } catch {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    return null;
  });
}

export interface DeezerArtist {
  id: number;
  name: string;
  link: string;
  picture_medium?: string;
  picture_big?: string;
  picture_xl?: string;
  nb_album?: number;
  nb_fan?: number;
  radio?: boolean;
  type: "artist";
}

export interface DeezerTrack {
  id: number;
  title: string;
  title_short?: string;
  link: string;
  duration: number;
  rank?: number;
  preview?: string;
  explicit_lyrics?: boolean;
  album?: { id: number; title: string; cover_medium?: string; release_date?: string };
}

export interface DeezerAlbum {
  id: number;
  title: string;
  link: string;
  cover_medium?: string;
  cover_big?: string;
  genre_id?: number;
  release_date?: string;
  record_type?: string;
  explicit_lyrics?: boolean;
}

type List<T> = { data: T[]; total?: number; next?: string };

/**
 * Deezer's top-level genre ids, as its /genre endpoint names them. Albums
 * carry one of these; it is how a related artist is kept or dropped.
 */
export const DEEZER_GENRES = {
  rap: new Set([116]),
  rnb: new Set([165, 169]),
  house: new Set([113, 106]),
} as const;

const MISSING = -1;

export async function searchArtists(q: string, limit = 10): Promise<DeezerArtist[]> {
  const body = await getJson<List<DeezerArtist>>(
    `/search/artist?q=${encodeURIComponent(q)}&limit=${limit}&order=RANKING`,
  );
  return body?.data ?? [];
}

export async function getArtist(id: number): Promise<DeezerArtist | null> {
  return getJson<DeezerArtist>(`/artist/${id}`);
}

export async function getTopTracks(id: number, limit = 10): Promise<DeezerTrack[]> {
  const body = await getJson<List<DeezerTrack>>(`/artist/${id}/top?limit=${limit}`);
  return body?.data ?? [];
}

export async function getAlbums(id: number, limit = 25): Promise<DeezerAlbum[]> {
  const body = await getJson<List<DeezerAlbum>>(`/artist/${id}/albums?limit=${limit}`);
  return body?.data ?? [];
}

/** One album in full: the list form sometimes omits the genre, this never does. */
export async function getAlbum(id: number): Promise<(DeezerAlbum & { genres?: { data: { id: number; name: string }[] } }) | null> {
  return getJson(`/album/${id}`);
}

export async function getRelated(id: number, limit = 20): Promise<DeezerArtist[]> {
  const body = await getJson<List<DeezerArtist>>(`/artist/${id}/related?limit=${limit}`);
  return body?.data ?? [];
}

/** Which chart an artist's albums say they belong on, or null when the albums carry no genre. */
export function chartFromAlbums(albums: DeezerAlbum[]): "rap" | "rnb" | "house" | "other" | null {
  const counts = { rap: 0, rnb: 0, house: 0, other: 0 };
  let tagged = 0;
  for (const a of albums) {
    const g = a.genre_id;
    if (g === undefined || g === null || g === MISSING || g === 0) continue;
    tagged++;
    if (DEEZER_GENRES.rap.has(g)) counts.rap++;
    else if (DEEZER_GENRES.rnb.has(g)) counts.rnb++;
    else if (DEEZER_GENRES.house.has(g)) counts.house++;
    else counts.other++;
  }
  if (tagged === 0) return null;
  const best = (Object.keys(counts) as (keyof typeof counts)[]).reduce((a, b) =>
    counts[b] > counts[a] ? b : a,
  );
  return best;
}

/**
 * Find the Deezer artist a roster name means.
 *
 * An exact match on the normalised name wins; failing that, a hit whose
 * name differs only by a stylisation Deezer tends to drop or add (a trailing
 * "." or "!", an "and"/"&"). Anything looser risks attaching the wrong
 * person's fans and catalogue to a listing, which is worse than nothing.
 * Among equal matches, the one with more fans is the one the name usually
 * means.
 */
export async function resolveArtist(
  name: string,
  aliases: string[] = [],
): Promise<DeezerArtist | null> {
  const exact = await exactMatches(name, aliases);
  return exact[0] ?? null;
}

async function exactMatches(name: string, aliases: string[]): Promise<DeezerArtist[]> {
  const wanted = new Set([name, ...aliases].map(nameKey).filter(Boolean));
  const hits = await searchArtists(name, 10);
  const exact = hits.filter((h) => wanted.has(nameKey(h.name)));
  exact.sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0));
  return exact;
}

/**
 * Resolve a name that is known to belong on a chart. Common names — a
 * "Kepler", a "Laidlaw" — exist several times over on Deezer, and the one
 * with the most fans is not necessarily the DJ. Each exact match is checked
 * against its own albums' genre; the first whose releases sit on the chart
 * wins, one with no genre on its releases is accepted when nothing better
 * exists, and a match whose catalogue is plainly something else is refused.
 */
export async function resolveArtistOnChart(
  name: string,
  aliases: string[],
  chart: "rap" | "rnb" | "house",
): Promise<{ artist: DeezerArtist; chart: ReturnType<typeof chartFromAlbums> } | null> {
  const exact = (await exactMatches(name, aliases)).slice(0, 3);
  let untagged: DeezerArtist | null = null;
  for (const a of exact) {
    const c = chartFromAlbums(await getAlbums(a.id, 6));
    const ok = chart === "rap" ? c === "rap" || c === "rnb" : chart === "rnb" ? c === "rnb" || c === "rap" : c === "house";
    if (ok) return { artist: a, chart: c };
    if (c === null && !untagged) untagged = a;
  }
  return untagged ? { artist: untagged, chart: null } : null;
}
