"use client";

import { useEffect, useRef } from "react";

/** Plays only the [start, end] window of a video, on a loop, muted. */
export default function LoopClip({ src, poster, start, end, className = "" }: { src: string; poster?: string; start: number; end: number; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let raf = 0;
    const toStart = () => {
      v.currentTime = start;
      v.play().catch(() => {});
    };
    const tick = () => {
      if (v.currentTime >= end || v.currentTime < start - 0.05 || v.ended) toStart();
      raf = requestAnimationFrame(tick);
    };
    const begin = () => {
      toStart();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    if (v.readyState >= 1) begin();
    else v.addEventListener("loadedmetadata", begin, { once: true });
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("loadedmetadata", begin);
    };
  }, [start, end]);
  return <video ref={ref} src={`${src}#t=${start}`} poster={poster} muted playsInline autoPlay preload="auto" className={className} />;
}
