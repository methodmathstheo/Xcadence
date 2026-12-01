/**
 * Reading a DistroKid earnings report.
 *
 * DistroKid has no API, so an independent artist's streams reach the venue
 * the only way they can: the artist downloads their own report from
 * DistroKid (Bank > Download bank details, a tab-separated file) and uploads
 * it here. The file never leaves this function with its contents intact —
 * what is kept is the stream count by month and by store for the claimed
 * artist, and the artist names the report carries so the owner can see the
 * claim is for the right person. Earnings, ISRCs, UPCs and countries are
 * read past and dropped.
 *
 * Columns are found by header name, so the order DistroKid uses this year
 * does not matter. Quantities on download stores and on video or UGC
 * platforms are not streams and are left out.
 */
import { nameKey } from "@/lib/music/name-key";

export type ParsedReport = {
  /** Distinct artist names in the report, most rows first. */
  reportArtists: string[];
  /** Rows that belonged to the claimed artist. */
  matchedRows: number;
  totalRows: number;
  /** Sale month (YYYY-MM) → streams for the claimed artist. Sorted ascending. */
  monthly: { month: string; streams: number }[];
  byStore: { store: string; streams: number }[];
  /** Mean streams per month over the most recent complete months. */
  monthlyStreams: number;
  monthsCovered: number;
};

export type ParseFailure = { error: string };

/** Streams are counted in the last this-many months the report covers. */
const RECENT_MONTHS = 3;

/** Stores whose quantity is a download, a video view or a UGC use, not a stream. */
const NOT_STREAMS = [
  "itunes", "amazon (", "amazon mp3", "google play", "7digital", "download",
  "tiktok", "instagram", "facebook", "snap", "youtube (content id)", "youtube (video)",
  "youtube (ugc)", "triller", "peloton", "roblox", "meta",
];

const HEADERS = {
  month: ["sale month"],
  store: ["store"],
  artist: ["artist"],
  quantity: ["quantity"],
  kind: ["song/album", "song or album"],
};

/**
 * Decode and parse. DistroKid's file is tab-separated and has been seen in
 * both UTF-8 and ISO-8859-1; the strict UTF-8 decoder tells which.
 */
export function parseDistroKidReport(bytes: ArrayBuffer, claimedName: string): ParsedReport | ParseFailure {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("iso-8859-1").decode(bytes);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { error: "The file has no rows in it." };

  // The header is the first line that names the columns needed. DistroKid
  // puts it on line one; this tolerates a note above it.
  let headerAt = -1;
  let cols: Record<keyof typeof HEADERS, number> | null = null;
  for (let i = 0; i < Math.min(lines.length, 5); i++) {
    const found = findColumns(lines[i].split("\t"));
    if (found) {
      headerAt = i;
      cols = found;
      break;
    }
  }
  if (!cols) {
    return {
      error:
        "This does not look like a DistroKid bank-details report: no header with Sale Month, Store, Artist, Quantity and Song/Album.",
    };
  }

  const wanted = nameKey(claimedName);
  const artistCounts = new Map<string, number>();
  const byMonth = new Map<string, number>();
  const byStore = new Map<string, number>();
  let matchedRows = 0;
  let totalRows = 0;

  for (let i = headerAt + 1; i < lines.length; i++) {
    const f = lines[i].split("\t");
    if (f.length <= Math.max(cols.month, cols.store, cols.artist, cols.quantity, cols.kind)) continue;
    totalRows++;
    const artist = (f[cols.artist] ?? "").trim();
    if (artist) artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);

    if (!artistMatches(artist, wanted)) continue;
    const kind = (f[cols.kind] ?? "").trim().toLowerCase();
    if (kind === "album") continue;
    const store = (f[cols.store] ?? "").trim();
    const storeKey = store.toLowerCase();
    if (NOT_STREAMS.some((s) => storeKey.includes(s))) continue;
    const month = (f[cols.month] ?? "").trim();
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const qty = Number((f[cols.quantity] ?? "").replace(/[,\s]/g, ""));
    if (!Number.isFinite(qty) || qty <= 0) continue;

    matchedRows++;
    byMonth.set(month, (byMonth.get(month) ?? 0) + qty);
    byStore.set(store, (byStore.get(store) ?? 0) + qty);
  }

  const reportArtists = [...artistCounts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 12);
  if (totalRows === 0) return { error: "No data rows under the header." };
  if (matchedRows === 0) {
    const named = reportArtists.slice(0, 4).join(", ");
    return {
      error: named
        ? `The report has no streaming rows for "${claimedName}". It names: ${named}.`
        : `The report has no streaming rows for "${claimedName}".`,
    };
  }

  const monthly = [...byMonth.entries()].map(([month, streams]) => ({ month, streams })).sort((a, b) => a.month.localeCompare(b.month));
  const recent = monthly.slice(-RECENT_MONTHS);
  const monthlyStreams = recent.reduce((s, m) => s + m.streams, 0) / recent.length;

  return {
    reportArtists,
    matchedRows,
    totalRows,
    monthly,
    byStore: [...byStore.entries()].map(([store, streams]) => ({ store, streams })).sort((a, b) => b.streams - a.streams),
    monthlyStreams: Math.round(monthlyStreams),
    monthsCovered: monthly.length,
  };
}

function findColumns(header: string[]): Record<keyof typeof HEADERS, number> | null {
  const norm = header.map((h) => h.trim().toLowerCase());
  const out: Partial<Record<keyof typeof HEADERS, number>> = {};
  for (const key of Object.keys(HEADERS) as (keyof typeof HEADERS)[]) {
    const idx = norm.findIndex((h) => HEADERS[key].includes(h));
    if (idx < 0) return null;
    out[key] = idx;
  }
  return out as Record<keyof typeof HEADERS, number>;
}

/**
 * The report's Artist column names the primary artist, sometimes with
 * collaborators after a comma, an ampersand or "feat.". The claim stands
 * when the claimed name is the primary one.
 */
function artistMatches(cell: string, wanted: string): boolean {
  if (!wanted) return false;
  if (nameKey(cell) === wanted) return true;
  const primary = cell.split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]?.trim() ?? "";
  return primary.length > 0 && nameKey(primary) === wanted;
}
