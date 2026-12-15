"use client";

import socials from "@/content/socials.json";
import type { LiveStats } from "@/lib/live";
import { useLiveStats } from "@/components/useLiveStats";

const fmt = (n: number) => n.toLocaleString("en-GB");
function compact(n: number) {
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}
const day = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DOT: Record<string, string> = { red: "bg-red-hi", navy: "bg-navy-hi", green: "bg-green-hi", purple: "bg-purple-hi", bone: "bg-bone" };
const HOVER: Record<string, string> = { red: "group-hover:text-red-hi", navy: "group-hover:text-navy-hi", green: "group-hover:text-green-hi", purple: "group-hover:text-purple-hi", bone: "group-hover:text-bone" };

/** Follower and view figures. Opens on what the server knew when it sent the page, then re-reads /api/stats each minute. */
export default function Socials({ initial }: { initial?: LiveStats | null }) {
  const live = useLiveStats(initial);
  const totals = live?.totals ?? socials.totals;
  const anyLive = live ? Object.values(live.values).some((v) => v.source === "live") : false;
  const checked = live ? new Date(live.checkedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="reveal">
      <div className="grid grid-cols-2 gap-4 border-b hairline pb-6 sm:gap-6">
        <div className="min-w-0">
          <p className="display text-[13vw] leading-[0.8] text-bone sm:text-[11vw] lg:text-[8vw]">{compact(totals.followers)}</p>
          <p className="mono mt-3">{fmt(totals.followers)} followers across the accounts I run</p>
        </div>
        <div className="min-w-0">
          <p className="display text-[13vw] leading-[0.8] text-red-hi sm:text-[11vw] lg:text-[8vw]">{compact(totals.views)}</p>
          <p className="mono mt-3">{fmt(totals.views)} public video views</p>
        </div>
      </div>

      <ul>
        {socials.platforms.map((p) => {
          const l = live?.values[p.id];
          const value = l ? l.value : p.value;
          const extraValue = l ? l.extraValue : p.extraValue;
          const tracked = ["mm", "ig", "tt", "prod"].includes(p.id);
          return (
            <li key={p.id} className="border-b hairline">
              <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-baseline justify-between gap-4 py-5">
                <span className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5">
                  <span className="flex items-baseline gap-3">
                    <span className={`inline-block h-2.5 w-2.5 shrink-0 translate-y-[-3px] rounded-full ${DOT[p.tone]}`} />
                    <span className={`display text-3xl transition-colors sm:text-4xl ${HOVER[p.tone]}`}>{p.name}</span>
                  </span>
                  <span className="mono">{p.handle}</span>
                  {tracked &&
                    (l?.source === "live" ? (
                      <span className="mono flex items-center gap-1.5 !text-green-hi">
                        <span className="pulse inline-block h-1.5 w-1.5 rounded-full bg-green-hi" />
                        Live
                      </span>
                    ) : (
                      <span className="mono" style={{ color: "var(--color-bone-3)" }}>As of {day(l?.asOf ?? socials.capturedAt)}</span>
                    ))}
                </span>
                <span className="flex flex-col items-end gap-1 text-right sm:flex-row sm:items-baseline sm:gap-4">
                  {extraValue !== null && p.extraUnit && <span className="mono order-last sm:order-first">{fmt(extraValue)} {p.extraUnit}</span>}
                  <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                    {value !== null && <span className="display text-3xl tabular-nums sm:text-4xl">{fmt(value)}</span>}
                    {p.unit && <span className="mono">{p.unit}</span>}
                    <span className={`mono ${value === null ? "" : "hidden sm:inline"}`}>↗</span>
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {/* The time is printed in the visitor's own time zone, so the server's version of this line may differ. */}
      <p className="mono mt-4" style={{ color: "var(--color-bone-3)" }} suppressHydrationWarning>
        {anyLive ? `Live figures read from the public pages, last checked ${checked}` : "Public figures, dated per account"}
      </p>
    </div>
  );
}

/** A single live figure for use inside a sentence, with the snapshot as its fallback. */
export function LiveCount({ id, extra = false, initial }: { id: "mm" | "ig" | "tt" | "prod"; extra?: boolean; initial?: LiveStats | null }) {
  const live = useLiveStats(initial);
  const p = socials.platforms.find((x) => x.id === id)!;
  const l = live?.values[id];
  const n = extra ? (l ? l.extraValue : p.extraValue) : l ? l.value : p.value;
  return <>{n === null ? "" : fmt(n)}</>;
}
