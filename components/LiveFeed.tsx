"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResolvedMedia } from "@/lib/content";
import MediaGrid from "@/components/MediaGrid";
import FeaturedStrip from "@/components/FeaturedStrip";

/** What the server is following right now. `rev` changes when one of the site's own posts is deleted or restored. */
export type Feed = { items: ResolvedMedia[]; rev: string };

/* One shared copy of /api/feed per page. The page arrives with the current state already in it; this re-reads it
   each minute while the tab is visible and whenever the tab comes back into view, so a new post appears and a
   deleted one goes without a reload. */
let current: Feed | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(f: Feed) => void>();

async function load() {
  try {
    const r = await fetch("/api/feed", { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    const next: Feed = { items: Array.isArray(j.items) ? j.items : [], rev: typeof j.rev === "string" ? j.rev : "" };
    if (current && JSON.stringify(current) === JSON.stringify(next)) return; // nothing changed: leave the page alone
    current = next;
    listeners.forEach((f) => f(next));
  } catch {
    // Offline or blocked: the page keeps what it has.
  }
}
const whenVisible = () => {
  if (!document.hidden) void load();
};

export function useFeed(initial?: Feed): Feed | null {
  const [feed, setFeed] = useState<Feed | null>(current ?? initial ?? null);
  useEffect(() => {
    listeners.add(setFeed);
    if (!timer) {
      current ??= initial ?? null;
      void load();
      timer = setInterval(whenVisible, 60_000);
      document.addEventListener("visibilitychange", whenVisible);
    }
    return () => {
      listeners.delete(setFeed);
      if (listeners.size === 0 && timer) {
        clearInterval(timer);
        timer = null;
        document.removeEventListener("visibilitychange", whenVisible);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return feed;
}

/** Once per page. When one of the site's own posts is deleted (or comes back), asks the server for the page again:
    the page keeps its place and state, and the post is simply no longer in it. */
export function FeedWatch({ initial }: { initial: Feed }) {
  const feed = useFeed(initial);
  const router = useRouter();
  const rev = useRef(initial.rev);
  useEffect(() => {
    if (feed && feed.rev !== rev.current) {
      rev.current = feed.rev;
      router.refresh();
    }
  }, [feed, router]);
  return null;
}

/** The site's own frames plus everything followed, newest first. */
function useMerged(base: ResolvedMedia[], initial?: Feed): ResolvedMedia[] {
  const feed = useFeed(initial);
  return useMemo(() => {
    const extra = feed?.items ?? [];
    if (extra.length === 0) return base;
    // A followed post is complete, so it stands in for the site's own (sometimes partial) copy of the same post.
    const followed = new Set(extra.map((m) => m.postShortcode.match(/^instagram:(.+):\d+$/)?.[1]).filter(Boolean));
    return [...extra, ...base.filter((m) => !followed.has(m.postShortcode))].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [base, feed]);
}

/** The whole gallery: the site's own frames plus anything posted since. */
export function LiveGallery({ base, initial }: { base: ResolvedMedia[]; initial?: Feed }) {
  const items = useMerged(base, initial);
  return (
    <>
      <div className="mb-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="display text-5xl sm:text-6xl lg:text-7xl">Gallery</h1>
        <p className="mono">{items.length} frames · Instagram and TikTok · tap one, then swipe</p>
      </div>
      <MediaGrid items={items} />
    </>
  );
}

/** The newest few, across everything. */
export function LatestStrip({ base, initial, count = 10 }: { base: ResolvedMedia[]; initial?: Feed; count?: number }) {
  const items = useMerged(base, initial);
  return <FeaturedStrip items={items.slice(0, count)} />;
}
