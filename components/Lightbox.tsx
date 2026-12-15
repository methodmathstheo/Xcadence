"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ResolvedMedia } from "@/lib/content";

type Props = {
  items: ResolvedMedia[];
  index: number | null;
  onClose: () => void;
  onIndex: (i: number) => void;
};

function linkify(text: string, tiktok: boolean) {
  return text.split(/(@[\w.]+)/g).map((part, i) =>
    part.startsWith("@") ? (
      <a
        key={i}
        href={tiktok ? `https://www.tiktok.com/${part.replace(/\.$/, "")}` : `https://www.instagram.com/${part.slice(1).replace(/\.$/, "")}/`}
        target="_blank"
        rel="noreferrer"
        className="text-acid hover:underline"
      >
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

const Arrow = ({ dir }: { dir: "left" | "right" }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={dir === "left" ? "M11 3 5 9l6 6" : "M7 3l6 6-6 6"} />
  </svg>
);

/** Full-screen viewer. Move between frames by swiping or dragging sideways, the arrows, the arrow keys or a sideways trackpad scroll. */
export default function Lightbox({ items, index, onClose, onIndex }: Props) {
  const open = index !== null;
  const item = open ? items[index] : null;
  const [showCaption, setShowCaption] = useState(true);
  const [dx, setDx] = useState(0); // how far the current frame is being dragged
  const [enter, setEnter] = useState<"left" | "right" | null>(null); // side the next frame comes in from
  const drag = useRef<{ id: number; x: number; y: number; t: number; sideways: boolean | null } | null>(null);
  const wheelLock = useRef(0);
  const many = items.length > 1;

  const go = useCallback(
    (dir: 1 | -1) => {
      if (index === null || items.length < 2) return;
      setEnter(dir === 1 ? "right" : "left");
      setDx(0);
      onIndex((index + dir + items.length) % items.length);
    },
    [index, items.length, onIndex],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose, go]);

  // Have the neighbouring photos ready so a swipe lands on a loaded frame.
  useEffect(() => {
    if (index === null || items.length < 2) return;
    for (const d of [1, -1]) {
      const n = items[(index + d + items.length) % items.length];
      if (n && !n.videoSrc) new Image().src = n.src;
    }
  }, [index, items]);

  if (!item) return null;

  const date = item.date ? new Date(item.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  const tiktok = item.postUrl.includes("tiktok.com");

  const release = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const mx = e.clientX - d.x;
    const quick = Math.abs(mx) / Math.max(1, performance.now() - d.t) > 0.5;
    if (d.sideways && (Math.abs(mx) > 70 || (quick && Math.abs(mx) > 24))) go(mx < 0 ? 1 : -1);
    else setDx(0);
  };

  // Rendered straight into <body>, so it always sits above the page (sections are their own stacking layers).
  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col bg-ink/95 backdrop-blur-sm" onClick={onClose}>
      <div className="flex items-center justify-between px-5 py-5 sm:px-8">
        <span className="mono">
          {index! + 1} / {items.length}
        </span>
        <button onClick={onClose} className="mono hover:text-bone transition-colors" aria-label="Close">
          Close
        </button>
      </div>

      <div
        className="relative flex flex-1 touch-pan-y select-none items-center justify-center overflow-hidden px-4"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (!many || (e.pointerType === "mouse" && e.button !== 0)) return;
          const t = e.target as HTMLElement;
          if (t.closest("button, a")) return;
          // The bottom strip of a video belongs to its own controls.
          if (t.tagName === "VIDEO" && e.clientY > t.getBoundingClientRect().bottom - 64) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), sideways: null };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const mx = e.clientX - d.x;
          const my = e.clientY - d.y;
          if (d.sideways === null && Math.abs(mx) + Math.abs(my) > 8) {
            d.sideways = Math.abs(mx) > Math.abs(my);
            if (d.sideways) e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (d.sideways) setDx(mx);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={(e) => {
          if (!many || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 30 || Date.now() < wheelLock.current) return;
          wheelLock.current = Date.now() + 450;
          go(e.deltaX > 0 ? 1 : -1);
        }}
      >
        {many && (
          <button onClick={() => go(-1)} aria-label="Previous" className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-bone/25 bg-ink/55 p-3 text-bone backdrop-blur transition-colors hover:border-bone sm:left-5">
            <Arrow dir="left" />
          </button>
        )}
        <div
          key={`${index}-${item.src}`}
          className={enter === "right" ? "lb-in-right" : enter === "left" ? "lb-in-left" : ""}
          style={{
            transform: dx ? `translateX(${dx}px)` : undefined,
            transition: dx ? "none" : "transform 0.22s ease-out, opacity 0.22s ease-out",
            opacity: dx ? Math.max(0.4, 1 - Math.abs(dx) / 700) : 1,
          }}
        >
          {item.videoSrc ? (
            <video src={item.videoSrc} poster={item.src} controls autoPlay playsInline className="max-h-[70vh] max-w-full object-contain" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.src} alt={item.alt} draggable={false} className="max-h-[70vh] max-w-full object-contain" />
          )}
        </div>
        {many && (
          <button onClick={() => go(1)} aria-label="Next" className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-bone/25 bg-ink/55 p-3 text-bone backdrop-blur transition-colors hover:border-bone sm:right-5">
            <Arrow dir="right" />
          </button>
        )}
      </div>

      <div className="px-5 pb-6 pt-4 sm:px-8" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto max-w-2xl">
          <div className="flex items-baseline justify-between gap-4">
            <p className="mono">
              {[date, item.location].filter(Boolean).join(" · ")}
              {typeof item.plays === "number" ? ` · ${item.plays.toLocaleString("en-GB")} views` : ""}
            </p>
            <div className="flex gap-4">
              <button onClick={() => setShowCaption((s) => !s)} className="mono hover:text-bone transition-colors">
                {showCaption ? "Hide caption" : "Caption"}
              </button>
              <a href={item.postUrl} target="_blank" rel="noreferrer" className="mono hover:text-bone transition-colors">
                {tiktok ? "TikTok ↗" : "Instagram ↗"}
              </a>
            </div>
          </div>
          {showCaption && item.caption && (
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-bone-2">{linkify(item.caption, tiktok)}</p>
          )}
          {item.video && !item.videoSrc && (
            <p className="mt-3 text-xs text-bone-3">Video plays on {tiktok ? "TikTok" : "Instagram"}. Open the post to watch.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
