"use client";

import { useMemo, useState } from "react";
import type { ResolvedMedia } from "@/lib/content";
import { useFeed, type Feed } from "@/components/LiveFeed";
import Lightbox from "@/components/Lightbox";
import { Tile } from "@/components/MediaGrid";

/* The digitals in the Modelling section.
   `own` are the ones listed in content/modelling.json (the server leaves out any that have been deleted). Any
   followed Instagram photo whose caption matches `match`, or whose post is listed in `codes`, joins them on its
   own and leaves again if the post is deleted. Until there are any, the lead photo stands in. */
export default function Digitals({ own, lead, match, codes, instagram, initial }: { own: ResolvedMedia[]; lead: ResolvedMedia | null; match: string; codes: string[]; instagram: string; initial?: Feed }) {
  const feed = useFeed(initial);
  const [open, setOpen] = useState<number | null>(null);

  const digitals = useMemo(() => {
    const re = new RegExp(match, "i");
    const followed = (feed?.items ?? []).filter((m) => !m.video && m.postUrl.includes("instagram.com") && (re.test(m.caption) || codes.some((c) => m.postShortcode.startsWith(`instagram:${c}:`))));
    const seen = new Set<string>();
    // The listed set leads, in its own order; anything picked up from Instagram follows.
    return [...own, ...followed].filter((m) => (seen.has(m.file) ? false : (seen.add(m.file), true)));
  }, [feed, own, match, codes]);

  if (digitals.length > 0) {
    return (
      <>
        <p className="mono reveal mb-4 flex items-center justify-between">
          <span>Digitals</span>
          <span>{digitals.length} {digitals.length === 1 ? "frame" : "frames"} · tap one, then swipe</span>
        </p>
        <div className={`grid gap-3 ${digitals.length === 1 ? "max-w-md grid-cols-1" : digitals.length === 2 ? "max-w-3xl grid-cols-2" : digitals.length === 3 ? "grid-cols-3" : "grid-cols-2 lg:grid-cols-4"}`}>
          {digitals.map((m, i) => (
            <div key={m.file} className="reveal aspect-[3/4]">
              <Tile item={m} onClick={() => setOpen(i)} className="h-full" />
            </div>
          ))}
        </div>
        <Lightbox items={digitals} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
      </>
    );
  }

  return (
    <>
      {lead && (
        <div className="reveal aspect-[3/4] w-full max-w-md">
          <Tile item={lead} onClick={() => setOpen(0)} className="h-full" />
        </div>
      )}
      <p className={`mono reveal ${lead ? "mt-4 max-w-md" : ""}`}>
        Recent digitals:{" "}
        <a href={instagram} target="_blank" rel="noreferrer" className="!text-bone hover:underline">
          on Instagram ↗
        </a>
      </p>
      {lead && <Lightbox items={[lead]} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />}
    </>
  );
}
