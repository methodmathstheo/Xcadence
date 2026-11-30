import socials from "@/content/socials.json";

const fmt = (n: number) => n.toLocaleString("en-GB");
function compact(n: number) {
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}
const DOT: Record<string, string> = { red: "bg-red-hi", navy: "bg-navy-hi", green: "bg-green-hi", purple: "bg-purple-hi", bone: "bg-bone" };
const HOVER: Record<string, string> = { red: "group-hover:text-red-hi", navy: "group-hover:text-navy-hi", green: "group-hover:text-green-hi", purple: "group-hover:text-purple-hi", bone: "group-hover:text-bone" };

type Insight = { value: string; label: string; source: string };

export default function Socials() {
  const updated = new Date(socials.capturedAt + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const insights = socials.insights as Insight[];
  return (
    <div className="reveal">
      <div className="grid grid-cols-2 gap-4 border-b hairline pb-6 sm:gap-6">
        <div className="min-w-0">
          <p className="display text-[13vw] leading-[0.8] text-bone sm:text-[11vw] lg:text-[8vw]">{compact(socials.totals.followers)}</p>
          <p className="mono mt-3">{fmt(socials.totals.followers)} followers across the accounts I run</p>
        </div>
        <div className="min-w-0">
          <p className="display text-[13vw] leading-[0.8] text-red-hi sm:text-[11vw] lg:text-[8vw]">{compact(socials.totals.views)}</p>
          <p className="mono mt-3">{fmt(socials.totals.views)} public video views</p>
        </div>
      </div>

      {insights.length > 0 && (
        <dl className="grid grid-cols-2 gap-y-8 border-b hairline py-8 lg:grid-cols-4">
          {insights.map((s) => (
            <div key={s.label}>
              <dt className="display text-4xl sm:text-5xl">{s.value}</dt>
              <dd className="mono mt-2">{s.label}</dd>
              <dd className="mono mt-1" style={{ color: "var(--color-bone-3)" }}>{s.source}</dd>
            </div>
          ))}
        </dl>
      )}

      <ul>
        {socials.platforms.map((p) => (
          <li key={p.id} className="border-b hairline">
            <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-baseline justify-between gap-4 py-5">
              <span className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5">
                <span className="flex items-baseline gap-3">
                  <span className={`inline-block h-2.5 w-2.5 shrink-0 translate-y-[-3px] rounded-full ${DOT[p.tone]}`} />
                  <span className={`display text-3xl transition-colors sm:text-4xl ${HOVER[p.tone]}`}>{p.name}</span>
                </span>
                <span className="mono">{p.handle}</span>
              </span>
              <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-baseline sm:gap-4">
                {p.extra && <span className="mono">{p.extra}</span>}
                <span className="flex items-baseline gap-3">
                  {p.value !== null && <span className="display text-3xl sm:text-4xl">{fmt(p.value)}</span>}
                  {p.unit && <span className="mono">{p.unit}</span>}
                  <span className="mono">↗</span>
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mono mt-4" style={{ color: "var(--color-bone-3)" }}>Public figures as of {updated}</p>
    </div>
  );
}
