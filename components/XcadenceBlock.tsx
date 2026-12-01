import XcadenceTerminal, { type Emerging } from "@/components/XcadenceTerminal";

/* The Xcadence section, drawn in Xcadence's own brand: ground, accent, Space Grotesk, ledger-bar mark,
   and the terminal from its landing page. */
const BARS = [
  { h: 0.42, c: "#9497a9" },
  { h: 0.59, c: "#b3b6c8" },
  { h: 0.78, c: "#8f84d3" },
  { h: 0.51, c: "#b3b6c8" },
  { h: 0.93, c: "#8f84d3" },
];

function Mark({ height = 20 }: { height?: number }) {
  const W = 24, H = 20, barW = 3.4, gap = (W - BARS.length * barW) / (BARS.length - 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} height={height} width={(height * W) / H} fill="none" aria-hidden="true" style={{ display: "block" }}>
      {BARS.map((b, i) => (
        <rect key={i} x={i * (barW + gap)} y={H - b.h * H} width={barW} height={b.h * H} rx={barW / 2} fill={b.c} />
      ))}
    </svg>
  );
}

const URL = "https://xcadencemusic.ai";
const LABEL = "font-xcmono text-[11px] font-medium uppercase tracking-[0.08em]";

/* Shown on the terminal as emerging artists. */
const EMERGING: Emerging[] = [
  { name: "THEOELWELL", note: "Essex · The St(art) 03.03.27", src: "/media/instagram/profile.jpg" },
  { name: "Travy", note: "Rap · Ireland · @travystop" },
  { name: "Elzzz", note: "Rap · Ireland" },
];

export default function XcadenceBlock() {
  return (
    <section id="xcadence" className="band band-xc scroll-mt-12 overflow-hidden px-5 py-20 font-grotesk text-xc-fg sm:py-28">
      <div className="reveal mx-auto flex max-w-[1080px] flex-col items-center text-center">
        <a href={URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2.5">
          <Mark height={22} />
          <span className="inline-flex flex-col items-start justify-center">
            <span className="text-[21px] font-semibold leading-none tracking-[-0.01em]">Xcadence</span>
            <span className="mt-[4px] text-[9px] leading-none tracking-[0.22em] text-xc-mute">ROYALTIES EXCHANGE</span>
          </span>
        </a>
        <p className={`${LABEL} mt-8 text-xc-accent`}>Simulated venue · Virtual currency</p>
        <h2 className="mt-3 max-w-[20ch] text-[34px] font-semibold leading-[1.06] tracking-[-0.03em] sm:text-6xl sm:leading-[1.04] lg:text-7xl">
          The exchange for what happens next <span className="text-xc-accent">in music.</span>
        </h2>
        <p className="mt-6 max-w-[54ch] text-[15px] leading-relaxed text-xc-dim sm:text-base">
          Buy and sell royalty shares in 398 real artists against a live automated market maker. The clock never stops, 32
          algorithmic traders push the quotes around with you, and every credit is virtual.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <a href={URL} target="_blank" rel="noreferrer" className="rounded-full bg-xc-accent px-6 py-2.5 text-[13px] font-semibold text-xc-ground transition-opacity hover:opacity-90">
            Open an account
          </a>
          <a href={URL} target="_blank" rel="noreferrer" className="rounded-full border border-xc-line-2 px-6 py-2.5 text-[13px] text-xc-dim transition-colors hover:border-xc-accent hover:text-xc-fg">
            Try as a guest
          </a>
        </div>
        <p className={`${LABEL} mt-5 !text-[9px] text-xc-mute`}>Guest access asks for nothing at all · xcadencemusic.ai</p>
      </div>

      <div className="reveal mx-auto mt-14 max-w-[1080px] sm:mt-16">
        <XcadenceTerminal artist="Playboi Carti" genre="Rage" start={10.61} emerging={EMERGING} />
      </div>

      <div className="reveal mx-auto mt-14 grid max-w-[1080px] grid-cols-2 gap-px bg-xc-line md:grid-cols-4">
        {[["398", "artists listed"], ["36 months", "of seeded history"], ["32", "algorithmic traders"], ["100.0k", "opening credits"]].map(([figure, label]) => (
          <div key={label} className="bg-xc-ground px-4 py-5 text-center">
            <div className="font-xcmono text-xl tabular-nums sm:text-2xl">{figure}</div>
            <div className={`${LABEL} mt-1 !text-[9px] text-xc-mute`}>{label}</div>
          </div>
        ))}
      </div>

      <div className="reveal mx-auto mt-px grid max-w-[1080px] gap-px bg-xc-line sm:grid-cols-3">
        {[
          ["Priced, not matched", "Every market is an automated market maker. Liquidity is always there and your slippage is quoted exactly before you commit."],
          ["Impact you can see", "The ticket shows fill price, average price and the mark it leaves behind, before the trade."],
          ["Fundamentals underneath", "Listener counts compound on a heavy-tailed process. Most names fade. A few go vertical."],
        ].map(([title, body]) => (
          <div key={title} className="bg-xc-ground p-5 text-left">
            <Mark height={11} />
            <h3 className="mt-3.5 text-[15px] font-medium">{title}</h3>
            <p className="mt-2 font-xcmono text-[11px] leading-relaxed text-xc-mute">{body}</p>
          </div>
        ))}
      </div>
      <p className="mx-auto mt-8 max-w-[1080px] text-center font-xcmono text-[10px] leading-relaxed text-xc-mute">
        Founded and built by Theo Elwell. All prices and figures are simulated. A virtual currency sandbox, not a financial product.
      </p>
    </section>
  );
}
