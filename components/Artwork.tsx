"use client";

import { useState } from "react";
import type { ResolvedMedia } from "@/lib/content";
import Lightbox from "./Lightbox";
import { Tile } from "./MediaGrid";

/** Lead cover plus the other studies. Grid shows 1200px versions; the lightbox opens the 3840px files. */
export default function Artwork({ items }: { items: ResolvedMedia[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [lead, ...rest] = items;
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-9">
        <div className="aspect-square lg:col-span-5">
          <Tile item={lead} onClick={() => setOpen(0)} className="h-full" />
        </div>
        <div className="grid grid-cols-4 gap-3 lg:col-span-4 lg:grid-cols-2">
          {rest.slice(0, 4).map((m, i) => (
            <div key={m.src} className="aspect-square">
              <Tile item={m} onClick={() => setOpen(i + 1)} className="h-full" />
            </div>
          ))}
        </div>
      </div>
      {rest.length > 4 && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          {rest.slice(4).map((m, i) => (
            <div key={m.src} className="aspect-square">
              <Tile item={m} onClick={() => setOpen(i + 5)} className="h-full" />
            </div>
          ))}
        </div>
      )}
      <Lightbox items={items} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </>
  );
}
