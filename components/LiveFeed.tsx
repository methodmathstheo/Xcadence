"use client";

import { useEffect, useMemo, useState } from "react";
import type { ResolvedMedia } from "@/lib/content";
import MediaGrid from "@/components/MediaGrid";
import FeaturedStrip from "@/components/FeaturedStrip";

/* Posts the server has picked up from TikTok and Instagram since the site was built.
   One shared read of /api/feed per page; the page shows its own set straight away and the new ones join it. */
let cache: ResolvedMedia[] | null = null;
let pending: Promise<ResolvedMedia[]> | null = null;

function loadFeed(): Promise<ResolvedMedia[]> {
  if (cache) return Promise.resolve(cache);
  pending ??= fetch("/api/feed", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { items: [] }))
    .then((j) => (cache = Array.isArray(j.items) ? (j.items as ResolvedMedia[]) : []))
    .catch(() => [])
    .finally(() => {
      pending = null;
    });
  return pending;
}

function useMerged(base: ResolvedMedia[]): ResolvedMedia[] {
  const [feed, setFeed] = useState<ResolvedMedia[]>(cache ?? []);
  useEffect(() => {
    let live = true;
    void loadFeed().then((f) => live && setFeed(f));
    return () => {
      live = false;
    };
  }, []);
  return useMemo(() => {
    const seen = new Set(base.map((m) => m.file));
    const extra = feed.filter((m) => !seen.has(m.file));
    if (extra.length === 0) return base;
    return [...extra, ...base].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [base, feed]);
}

/** The whole gallery: the site's own frames plus anything posted since. */
export function LiveGallery({ base }: { base: ResolvedMedia[] }) {
  const items = useMerged(base);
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
export function LatestStrip({ base, count = 10 }: { base: ResolvedMedia[]; count?: number }) {
  const items = useMerged(base);
  return <FeaturedStrip items={items.slice(0, count)} />;
}
