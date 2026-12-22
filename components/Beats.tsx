"use client";

import { useEffect, useRef, useState } from "react";

export type Beat = { slug: string; title: string; genre: string; bpm: number | null; key: string; peaks: number[] };

const DM = "https://ig.me/m/prodtagyourit";

/** The beats for sale: one player shared by every row, each row's waveform doubling as its seek bar. */
export default function Beats({ beats }: { beats: Beat[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0); // 0 to 1
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 6000);
    return () => clearTimeout(t);
  }, [copied]);

  const play = (slug: string, from?: number) => {
    const a = audio.current;
    if (!a) return;
    const seek = () => { if (from !== undefined && a.duration) a.currentTime = from * a.duration; };
    if (current !== slug) {
      a.src = `/beats/${slug}.mp3`;
      setCurrent(slug);
      setAt(from ?? 0);
      if (from !== undefined) a.addEventListener("loadedmetadata", seek, { once: true });
    } else seek();
    a.play().catch(() => setPlaying(false));
  };

  const enquire = (b: Beat) => {
    navigator.clipboard?.writeText(`Hi Theo, I'm interested in buying the beat "${b.title}" from your site.`).then(() => setCopied(b.slug), () => {});
  };

  return (
    <div>
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setAt(0); }}
        onTimeUpdate={(e) => { const a = e.currentTarget; if (a.duration) setAt(a.currentTime / a.duration); }}
      />
      <ul className="border-t border-bone/20">
        {beats.map((b) => {
          const on = current === b.slug;
          const live = on && playing;
          const info = [b.genre, b.bpm ? `${b.bpm} BPM` : "", b.key].filter(Boolean).join(" · ");
          return (
            <li key={b.slug} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 border-b border-bone/20 py-4 lg:grid-cols-[auto_minmax(0,17rem)_1fr_auto] lg:gap-x-8">
              <button
                type="button"
                onClick={() => (live ? audio.current?.pause() : play(b.slug))}
                aria-label={`${live ? "Pause" : "Play"} ${b.title}`}
                className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${on ? "border-red-hi bg-red-hi text-ink" : "border-bone/40 text-bone hover:border-red-hi hover:text-red-hi"}`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
                  {live ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
                </svg>
              </button>
              <div className="min-w-0">
                <h4 className={`display text-2xl leading-none transition-colors sm:text-3xl ${on ? "text-red-hi" : "text-bone"}`}>{b.title}</h4>
                {info && <p className="mono mt-2">{info}</p>}
              </div>
              <button
                type="button"
                tabIndex={-1}
                aria-hidden
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); play(b.slug, Math.min(0.99, Math.max(0, (e.clientX - r.left) / r.width))); }}
                className="col-span-3 row-start-2 flex h-10 w-full cursor-pointer items-center gap-[2px] lg:col-span-1 lg:row-start-auto"
              >
                {b.peaks.map((p, i) => (
                  <span key={i} className={`min-w-0 flex-1 rounded-full ${on && i / b.peaks.length < at ? "bg-red-hi" : "bg-bone/30"}`} style={{ height: `${Math.max(8, p)}%` }} />
                ))}
              </button>
              <a
                href={DM}
                target="_blank"
                rel="noreferrer"
                onClick={() => enquire(b)}
                aria-label={`Enquire about ${b.title} on Instagram`}
                className="mono inline-flex items-center bg-bone px-4 py-3 !text-ink transition-opacity hover:opacity-85"
              >
                Enquire →
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mono mt-4 leading-relaxed" aria-live="polite">
        {copied ? "Message copied: paste it into the chat with @prodtagyourit" : "Tagged previews · enquire for the untagged file, a lease or an exclusive"}
      </p>
    </div>
  );
}
