"use client";

import { Avatar } from "@/components/Avatar";
import { Panel, TierBadge } from "@/components/ui";
import { EVENT_LABEL } from "@/lib/sim/constants";
import { fmtCompact, fmtListeners, fmtPct } from "@/lib/format";
import { fmtSimDate } from "@/lib/sim/time";

export interface ProfilePayload {
  source: "open" | "unavailable";
  /** Real tags, most-attested first. Empty where no source had any. */
  genres: string[];
  genreIsReal: boolean;
  avatar: string | null;
  identity: {
    mbid: string | null; deezerId: number | null; deezerUrl: string | null;
    fans: number | null; catalogue: "deezer" | "musicbrainz" | null;
    bio: string | null; bioUrl: string | null;
    area: string | null; beginYear: number | null;
  } | null;
  about: {
    genre: string; tier: string; debutMs: number; debutLabel: string; active: boolean;
    exitMs: number | null; exitReason: string | null; monthsListed: number;
    listeners: number; peakListeners: number; peakMonthMs: number;
    bestRank: number | null; volatility: number; monthlyRoyalty: number;
    notable: { tMs: number; kind: string; headline: string }[];
  };
  releases: Release[];
  topTracks: TopTrack[];
  provenance: {
    scene: string | null; country: string | null;
    /** listeners | fans | streams | generated */
    sizedBy: string | null; fansAtListing: number | null;
    verifiedStreams: number | null; verifiedAt: number | null;
  };
}

export interface TopTrack {
  title: string;
  link: string;
  durationSec: number;
  rank: number | null;
  coverUrl: string | null;
}

interface Release {
  title: string;
  type: string;
  year: number | null;
  date: string | null;
  mbid: string;
  coverUrl: string | null;
}

export function ArtistHeader({
  name,
  profile,
}: {
  name: string;
  profile: ProfilePayload | null;
}) {
  return <Avatar name={name} src={profile?.avatar} size={64} />;
}

/**
 * About: the real biography first, then the simulated career beneath it,
 * separated so it is never ambiguous which is which.
 */
export function AboutPanel({ profile }: { profile: ProfilePayload | null }) {
  if (!profile) return <div className="label px-3 py-8 text-center">Loading profile…</div>;
  const a = profile.about;
  const id = profile.identity;
  const trajectory =
    a.listeners >= a.peakListeners * 0.95
      ? "at or near their simulated peak"
      : a.listeners >= a.peakListeners * 0.5
        ? `down from a simulated peak of ${fmtListeners(a.peakListeners)}`
        : `well below a simulated peak of ${fmtListeners(a.peakListeners)}`;

  return (
    <Panel title="About" bodyClass="p-4">
      {profile.genres.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {profile.genres.slice(0, 6).map((g) => (
            <span key={g} className="label border border-line-2 px-1.5 py-px text-fg-dim">
              {g}
            </span>
          ))}
        </div>
      )}

      {id?.bio ? (
        <>
          <p className="text-sm leading-relaxed text-fg">{id.bio}</p>
          <p className="label mt-2">
            {[id.area, id.beginYear ? `active from ${id.beginYear}` : null]
              .filter(Boolean)
              .join(" · ")}
            {id.bioUrl && (
              <>
                {" · "}
                <a
                  href={id.bioUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-cyan hover:underline"
                >
                  Wikipedia ↗
                </a>
              </>
            )}
          </p>
        </>
      ) : (
        <p className="text-xs leading-relaxed text-fg-mute">
          No biography found for this name in the open sources. Nothing is written here in its
          place.
        </p>
      )}

      <SizingNote profile={profile} />

      <div className="mt-4 border-t border-line pt-3">
        <div className="label mb-2">In this simulation</div>
        <p className="text-xs leading-relaxed text-fg-dim">
          Listed {a.debutLabel} in{" "}
          <span className="text-fg" title={profile.genreIsReal ? "From MusicBrainz or Wikidata" : "No genre tag in either source; this is a placeholder"}>
            {a.genre}
          </span>
          , currently{" "}
          <TierBadge tier={a.tier} />. {a.monthsListed} months on the exchange,{" "}
          {fmtListeners(a.listeners)} monthly listeners — {trajectory}
          {a.bestRank ? `, best rank #${a.bestRank}` : ""}.{" "}
          {a.active ? (
            <>
              Royalties running at {fmtCompact(a.monthlyRoyalty)} credits a month against{" "}
              {fmtPct(a.volatility, 0)} annualised volatility.
            </>
          ) : (
            <span className="text-down">
              Delisted {a.exitMs ? fmtSimDate(a.exitMs) : "—"}
              {a.exitReason ? ` (${a.exitReason})` : ""}; contracts pay nothing from that date.
            </span>
          )}
        </p>
      </div>

      {a.notable.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="label mb-2">Simulated career events</div>
          <ul className="space-y-1">
            {a.notable.map((e, i) => (
              <li key={i} className="flex items-baseline gap-2 text-xs">
                <span className="num shrink-0 text-fg-mute">{fmtSimDate(e.tMs)}</span>
                <span className="label w-24 shrink-0">{EVENT_LABEL[e.kind] ?? e.kind}</span>
                <span className="truncate text-fg-dim">{e.headline}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-fg-mute">
        The biography, photograph, genre tags, catalogue and top tracks are real, from Wikipedia,
        {id?.catalogue === "musicbrainz" ? " MusicBrainz" : " Deezer"} and Wikidata. The opening
        size is real too (see above). Everything else under{" "}
        <span className="text-fg-dim">In this simulation</span> is not: the path listeners take
        from that opening, royalties, tier, volatility, rank and every event listed are output
        from a seeded random number generator and describe nobody.
      </p>
    </Panel>
  );
}

/**
 * Where the listing's opening size came from. Every artist has exactly one
 * of these, and the reader should never have to guess which.
 */
function SizingNote({ profile }: { profile: ProfilePayload }) {
  const p = profile.provenance;
  const fans = profile.identity?.fans ?? p.fansAtListing;
  let line: React.ReactNode;
  switch (p.sizedBy) {
    case "streams":
      line = (
        <>
          <span className="text-up">Verified streams.</span> Opened at{" "}
          {fmtCompact(p.verifiedStreams ?? 0)} streams a month, from a distributor report the artist
          uploaded and the venue owner approved
          {p.verifiedAt ? ` on ${new Date(p.verifiedAt).toLocaleDateString("en-GB")}` : ""}.
        </>
      );
      break;
    case "listeners":
      line = <>Opened at this artist&apos;s real Spotify monthly listeners, from the public rankings.</>;
      break;
    case "fans":
      line = (
        <>
          Below the public rankings&apos; 500k floor, so opened at a size estimated from{" "}
          {fans ? `${fmtCompact(fans)} ` : ""}Deezer fans, by a fit against the artists that appear
          in both.
        </>
      );
      break;
    case "generated":
      line = <>No public audience figure for this name; the opening size was generated.</>;
      break;
    default:
      line = <>Opened at this artist&apos;s public audience figure where one exists.</>;
  }
  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="label mb-2">
        Opening size{p.scene ? ` · ${p.scene}` : ""}
        {p.country ? ` · ${p.country}` : ""}
      </div>
      <p className="text-xs leading-relaxed text-fg-dim">{line}</p>
    </div>
  );
}

/** Top tracks, as Deezer ranks them. Titles link out; nothing plays here. */
export function TopTracksPanel({ profile }: { profile: ProfilePayload | null }) {
  const tracks = profile?.topTracks ?? [];
  if (!profile || tracks.length === 0) return null;
  return (
    <Panel title="Top tracks" right={<span className="label">Deezer · by plays</span>}>
      <ol className="divide-y divide-line/60">
        {tracks.map((t, i) => (
          <li key={t.link} className="flex items-center gap-3 px-3 py-1.5 text-xs">
            <span className="num w-5 shrink-0 text-fg-mute">{i + 1}</span>
            {t.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.coverUrl} alt="" loading="lazy" className="h-6 w-6 shrink-0 border border-line-2 object-cover" />
            )}
            <a href={t.link} target="_blank" rel="noreferrer noopener" className="truncate text-fg hover:text-cyan hover:underline" title={t.title}>
              {t.title}
            </a>
            <span className="num ml-auto shrink-0 text-fg-mute">
              {Math.floor(t.durationSec / 60)}:{String(t.durationSec % 60).padStart(2, "0")}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Discography. Real releases from Deezer or MusicBrainz, sleeves from the same source. */
export function DiscographyPanel({ profile }: { profile: ProfilePayload | null }) {
  if (!profile) return null;
  const releases: Release[] = profile.releases ?? [];

  if (releases.length === 0) {
    return (
      <Panel title="Discography" right={<span className="label">real releases only</span>}>
        <div className="px-4 py-8 text-center">
          <p className="text-sm text-fg-dim">No catalogue found for this name.</p>
          <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-fg-mute">
            Neither Deezer nor MusicBrainz returned an exact match, so nothing is shown. A
            catalogue is not something this application will invent for a real person.
          </p>
        </div>
      </Panel>
    );
  }

  const albums = releases.filter((r) => r.type === "album").length;
  return (
    <Panel
      title="Discography"
      right={
        <span className="label">
          {profile.identity?.catalogue === "musicbrainz" ? "MusicBrainz" : "Deezer"} ·{" "}
          {releases.length} releases · {albums} albums
        </span>
      }
      bodyClass="max-h-[520px] overflow-auto p-3"
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {releases.map((r) => (
          <li key={r.mbid}>
            <a
              href={
                r.mbid.startsWith("deezer:")
                  ? `https://www.deezer.com/album/${r.mbid.slice("deezer:".length)}`
                  : `https://musicbrainz.org/release-group/${r.mbid}`
              }
              target="_blank"
              rel="noreferrer noopener"
              className="block hover:opacity-80"
            >
              <span
                className="mb-2 block aspect-square w-full overflow-hidden border border-line-2"
                style={{ background: coverGradient(r.title) }}
              >
                {r.coverUrl && (
                  // Cover Art Archive 404s where no sleeve exists; the onError
                  // hides the image and the gradient behind it shows through.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={r.coverUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                )}
              </span>
              <span className="block truncate text-xs text-fg" title={r.title}>
                {r.title}
              </span>
              <span className="label mt-0.5 block">
                {r.type} · {r.year ?? "—"}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Deterministic sleeve art for generated releases. */
function coverGradient(title: string): string {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  const a = h % 360;
  const b = (a + 55) % 360;
  return `linear-gradient(145deg, hsl(${a} 34% 26%), hsl(${b} 30% 12%))`;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-fg-mute">{k}</dt>
      <dd className="num text-fg">{v}</dd>
    </div>
  );
}
