"use client";

import { useEffect, useRef } from "react";

export type Reel = { id: string; title: string; file: string; poster: string; url: string };

/** One short vertical video. Plays muted while it is on screen and pauses when it leaves. */
function ReelVideo({ reel }: { reel: Reel }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      v.controls = true;
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return <video ref={ref} src={reel.file} poster={reel.poster} muted loop playsInline preload="none" aria-label={reel.title} className="aspect-[9/16] w-full bg-ink object-cover" />;
}

export default function Reels({ reels, frameClass = "rounded-xl border border-bone/15", captionClass = "mono mt-3 block leading-relaxed !text-bone/80 hover:!text-bone" }: { reels: Reel[]; frameClass?: string; captionClass?: string }) {
  return (
    <ul className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0">
      {reels.map((r) => (
        <li key={r.id} className="w-[62vw] shrink-0 snap-center sm:w-auto">
          <div className={`overflow-hidden shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] ${frameClass}`}>
            <ReelVideo reel={r} />
          </div>
          <a href={r.url} target="_blank" rel="noreferrer" className={captionClass}>
            {r.title} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}
