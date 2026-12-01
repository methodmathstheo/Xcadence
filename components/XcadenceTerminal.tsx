"use client";

import { useEffect, useRef, useState } from "react";

/* The landing terminal from xcadencemusic.ai, ported with the same colours, chart idioms and seeded motion.
   The quotes walk locally from a fixed seed. Nothing here is a real price. */

const UP = "#3fd39a";
const DOWN = "#f2647c";
const ACCENT = "#8f84d3";
const LINE = "#2e3348";
const LABEL = "font-xcmono text-[9px] font-medium uppercase tracking-[0.08em] text-xc-mute";
const NUM = "font-xcmono tabular-nums tracking-[-0.015em]";

export type Emerging = { name: string; note: string; src?: string };

/** mulberry32, the same generator the exchange uses, so the series matches the real landing page. */
class RNG {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(lo = 0, hi = 1): number {
    return lo + this.next() * (hi - lo);
  }
}

type Candle = { o: number; h: number; l: number; c: number; v: number };

function nextCandle(open: number, rng: RNG): Candle {
  const jump = rng.next() < 0.04 ? rng.uniform(0.06, 0.2) * (rng.next() < 0.7 ? 1 : -1) : 0;
  const close = Math.max(6, open * Math.exp(0.004 + (rng.next() - 0.5) * 0.032 + jump));
  const hi = Math.max(open, close) * (1 + rng.uniform(0, 0.014));
  const lo = Math.min(open, close) * (1 - rng.uniform(0, 0.014));
  return { o: open, c: close, h: hi, l: lo, v: rng.uniform(0.25, 1) ** 2 * 1400 + 120 };
}

function initialCandles(count: number, seed: number, start: number): Candle[] {
  const rng = new RNG(seed);
  const out: Candle[] = [];
  let last = start / Math.exp(0.004 * count);
  for (let i = 0; i < count; i++) {
    out.push(nextCandle(last, rng));
    last = out[out.length - 1].c;
  }
  return out;
}

/** Depth ladder around a mid, from the market maker's cost curve. */
function book(mid: number, levels = 7) {
  const b = 900;
  const vMax = mid * 3.1;
  const qAt = (p: number) => b * Math.log(p / (vMax - p));
  const q0 = qAt(mid);
  const side = (sign: 1 | -1) => {
    let total = 0;
    return Array.from({ length: levels }, (_, i) => {
      const price = mid * (1 + sign * 0.0022 * (i + 1));
      const qty = Math.abs(qAt(price) - q0) / (i + 1) + 40;
      total += qty;
      return { price, qty, total };
    });
  };
  return { asks: side(1), bids: side(-1) };
}

const credits = (n: number, dp = 2) => n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const signedPct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${(Math.abs(x) * 100).toFixed(2)}%`;
const compact = (n: number) => (n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : credits(n, n >= 100 ? 0 : 2));

/** Runs a callback on an interval only while the element is on screen and the tab is visible. */
function useVisibleInterval(ref: React.RefObject<HTMLElement | null>, fn: () => void, period: number) {
  const cb = useRef(fn);
  useEffect(() => {
    cb.current = fn;
  });
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let onScreen = false;
    const sync = () => {
      const run = onScreen && !document.hidden;
      if (run && !timer) timer = setInterval(() => cb.current(), period);
      if (!run && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      sync();
    });
    if (ref.current) io.observe(ref.current);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (timer) clearInterval(timer);
    };
  }, [ref, period]);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COUNT = 56;
const SEED = 7781;

function Avatar({ name, src, size = 22 }: { name: string; src?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const words = name.trim().split(/[\s&]+/).filter(Boolean);
  const initials = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  const photo = !!src && !failed;
  return (
    <span
      className="inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        border: "1px solid #3d4359",
        background: photo ? "#24283a" : `linear-gradient(140deg, hsl(${hue} 42% 30%), hsl(${(hue + 40) % 360} 38% 18%))`,
      }}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)} style={{ width: size, height: size, objectFit: "cover" }} />
      ) : (
        <span className={`${NUM} font-medium`} style={{ fontSize: Math.max(9, Math.round(size * 0.36)), color: `hsl(${hue} 55% 78%)`, letterSpacing: "0.02em" }}>
          {initials}
        </span>
      )}
    </span>
  );
}

export default function XcadenceTerminal({ artist, genre, start, emerging }: { artist: string; genre: string; start: number; emerging: Emerging[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<Candle[]>(() => initialCandles(COUNT, SEED, start));
  const [days, setDays] = useState(0);
  const rng = useRef<RNG | null>(null);

  // A bar forms on the right edge every 1.5s; the window is fixed so the chart scrolls rather than compressing.
  useVisibleInterval(
    frame,
    () => {
      rng.current ??= new RNG(SEED ^ 0x1f123bb5);
      const r = rng.current;
      setCandles((cs) => [...cs, nextCandle(cs[cs.length - 1].c, r)].slice(-COUNT));
    },
    1500,
  );
  // 43200x: one simulated day every two seconds.
  useVisibleInterval(frame, () => setDays((d) => d + 1), 2000);

  const d = new Date(Date.UTC(2029, 2, 14) + days * 86_400_000);
  const simDate = `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const last = candles[candles.length - 1];
  const change = last.c / candles[0].o - 1;
  const tone = change >= 0 ? UP : DOWN;
  const depth = book(last.c);

  return (
    <div ref={frame} className="relative text-left">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-8 -inset-y-10 -z-10 opacity-70 blur-3xl"
        style={{ background: "radial-gradient(60% 55% at 50% 42%, rgba(143,132,211,0.30), transparent 70%)" }}
      />
      <div className="overflow-hidden rounded-xl border border-[#3d4359]/70 bg-xc-panel shadow-[0_28px_80px_-28px_rgba(0,0,0,0.85)]">
        {/* chrome */}
        <div className="flex items-center gap-2.5 border-b border-xc-line bg-xc-ground/70 px-3 py-2">
          <Avatar name={artist} />
          <span className="truncate text-[12px] text-xc-fg">{artist}</span>
          <span className={`${LABEL} hidden border border-[#3d4359] px-1.5 py-px sm:inline`}>{genre}</span>
          <span className={`${NUM} text-[11px]`} style={{ color: tone }}>{credits(last.c)}</span>
          <span className={`${NUM} hidden text-[11px] sm:inline`} style={{ color: tone }}>{signedPct(change)}</span>
          <span className="ml-auto flex items-center gap-2.5">
            <span className={`${NUM} hidden text-[10px] text-xc-mute md:inline`}>{simDate}</span>
            <span className={`${LABEL} hidden border border-[#3d4359] px-1.5 py-px md:inline`}>43200×</span>
            <span className="flex items-center gap-1.5">
              <span className="xc-pulse inline-block h-1.5 w-1.5 rounded-full" style={{ background: UP }} />
              <span className={LABEL}>Live</span>
            </span>
          </span>
        </div>

        {/* chart and depth book */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_168px]">
          <Candles candles={candles} />
          <div className="hidden flex-col border-l border-xc-line sm:flex">
            <div className="flex items-center justify-between px-2.5 py-1.5">
              <span className={LABEL}>Price</span>
              <span className={LABEL}>Size</span>
            </div>
            <div className="flex flex-col-reverse">
              {depth.asks.map((l, i) => (
                <Level key={`a${i}`} level={l} tone={DOWN} max={depth.asks[depth.asks.length - 1].total} />
              ))}
            </div>
            <div className="my-0.5 flex items-baseline justify-between border-y border-xc-line px-2.5 py-1">
              <span className={`${NUM} text-xs text-xc-fg`}>{credits(last.c)}</span>
              <span className={LABEL}>mid</span>
            </div>
            <div>
              {depth.bids.map((l, i) => (
                <Level key={`b${i}`} level={l} tone={UP} max={depth.bids[depth.bids.length - 1].total} />
              ))}
            </div>
          </div>
        </div>

        {/* emerging artists */}
        <div className="flex items-center justify-between border-t border-xc-line px-2.5 py-1.5">
          <span className={`${LABEL} !text-xc-accent`}>Emerging artists</span>
          <span className={LABEL}>Debut tier</span>
        </div>
        <div className="grid grid-cols-1 gap-px border-t border-xc-line bg-xc-line sm:grid-cols-3">
          {emerging.map((a) => (
            <div key={a.name} className="flex items-center gap-2.5 bg-xc-panel px-2.5 py-2">
              <Avatar name={a.name} src={a.src} size={26} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] text-xc-fg">{a.name}</div>
                <div className={`${LABEL} mt-0.5 truncate`}>{a.note}</div>
              </div>
              <span className={`${LABEL} shrink-0 border border-xc-accent/50 px-1.5 py-px !text-xc-accent`}>Emerging</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Level({ level, tone, max }: { level: { price: number; qty: number; total: number }; tone: string; max: number }) {
  return (
    <div className="relative flex items-center justify-between px-2.5 py-[2px] text-[10px]">
      <span aria-hidden className="absolute inset-y-0 right-0" style={{ width: `${(level.total / max) * 100}%`, background: `${tone}1c` }} />
      <span className={`${NUM} relative`} style={{ color: tone }}>{credits(level.price)}</span>
      <span className={`${NUM} relative text-xc-mute`}>{compact(level.qty)}</span>
    </div>
  );
}

/** Candlesticks in plain SVG. The price ladder is HTML on top, so figures keep their shape at any width. */
function Candles({ candles }: { candles: Candle[] }) {
  const W = 1000;
  const H = 300;
  const volH = 44;
  const priceH = H - volH - 10;
  const hi = Math.max(...candles.map((c) => c.h));
  const lo = Math.min(...candles.map((c) => c.l));
  const pad = (hi - lo) * 0.1 || 1;
  const top = hi + pad;
  const bot = Math.max(0, lo - pad);
  const maxV = Math.max(...candles.map((c) => c.v));
  const step = W / candles.length;
  const bodyW = Math.max(1.5, Math.min(10, step * 0.6));
  const frac = (p: number) => (top - p) / (top - bot || 1);
  const y = (p: number) => frac(p) * priceH;
  const lastClose = candles[candles.length - 1].c;
  const gridlines = [0, 1, 2, 3, 4].map((i) => bot + ((top - bot) * i) / 4);

  return (
    <div className="relative h-[210px] w-full pr-[52px] sm:h-[268px]">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label="Simulated price chart">
        {gridlines.map((p, i) => (
          <line key={i} x1={0} x2={W} y1={y(p)} y2={y(p)} stroke={LINE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {candles.map((c, i) => {
          const x = i * step + step / 2;
          const rising = c.c >= c.o;
          const col = rising ? UP : DOWN;
          return (
            <g key={i}>
              <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <rect
                x={x - bodyW / 2}
                y={Math.min(y(c.o), y(c.c))}
                width={bodyW}
                height={Math.max(1, Math.abs(y(c.c) - y(c.o)))}
                fill={rising ? "none" : col}
                stroke={col}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
        <g transform={`translate(0, ${priceH + 10})`}>
          {candles.map((c, i) => (
            <rect key={i} x={i * step + step / 2 - bodyW / 2} y={volH - (c.v / maxV) * volH} width={bodyW} height={(c.v / maxV) * volH} fill={c.c >= c.o ? UP : DOWN} opacity={0.38} />
          ))}
        </g>
        <line x1={0} x2={W} y1={y(lastClose)} y2={y(lastClose)} stroke={ACCENT} strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {gridlines.map((p, i) => (
          <span key={i} className={`${NUM} absolute right-0 -translate-y-1/2 text-[10px] text-xc-mute`} style={{ top: `${frac(p) * (priceH / H) * 100}%` }}>
            {credits(p)}
          </span>
        ))}
        <span
          className={`${NUM} absolute right-0 -translate-y-1/2 px-1 py-[1px] text-[10px] font-semibold text-xc-ground`}
          style={{ top: `${frac(lastClose) * (priceH / H) * 100}%`, background: ACCENT }}
        >
          {credits(lastClose)}
        </span>
      </div>
    </div>
  );
}
