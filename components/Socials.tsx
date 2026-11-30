import socials from "@/content/socials.json";

const fmt = (n: number) => n.toLocaleString("en-GB");
function compact(n: number) {
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}
export const totalFollowing = socials.platforms.reduce((a, p) => a + p.followers, 0);

type Insight = { value: string; label: string; source: string };

export default function Socials() {
  const updated = new Date(socials.capturedAt + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const insights = socials.insights as Insight[];
  return (
    <div className="reveal">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-6">
        <p className="display text-[22vw] leading-[0.8] text-acid sm:text-[14vw] lg:text-[10vw]">{compact(totalFollowing)}</p>
        <p className="mono pb-2 text-right">
          {fmt(totalFollowing)} followers
          <br />
          across the accounts I run
        </p>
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
                <span className="display text-3xl transition-colors group-hover:text-acid sm:text-4xl">{p.name}</span>
                <span className="mono">{p.handle}</span>
              </span>
              <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-baseline sm:gap-4">
                {p.extra && <span className="mono">{p.extra}</span>}
                <span className="flex items-baseline gap-3">
                  <span className="display text-3xl sm:text-4xl">{fmt(p.followers)}</span>
                  <span className="mono hidden sm:inline">followers</span>
                  <span className="mono transition-colors group-hover:text-acid">↗</span>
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
