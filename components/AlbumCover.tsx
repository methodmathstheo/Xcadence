"use client";

import { useState } from "react";

/** Shows the real artwork from /media/instagram/album-artwork.jpg when it has been uploaded; otherwise a typographic stand-in. */
export default function AlbumCover() {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-square w-full overflow-hidden border hairline bg-ink-2">
      <div className="absolute inset-0 flex flex-col justify-between p-5 sm:p-7" style={{ background: "radial-gradient(120% 90% at 20% 10%, #5a0707 0%, #1a0303 45%, #050505 100%)" }}>
        <div className="mono flex justify-between !text-bone">
          <span>THEOELWELL</span>
          <span>03/03/27</span>
        </div>
        <p className="display text-[18vw] leading-[0.8] text-bone sm:text-[11vw] lg:text-[7vw]">
          The
          <br />
          St<span className="text-acid">(art)</span>
        </p>
        <div className="mono flex justify-between">
          <span>Old Leigh · Leigh-on-Sea, Essex</span>
          <span>LP</span>
        </div>
      </div>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/media/instagram/album-artwork.jpg" alt="The St(art), album artwork" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      )}
    </div>
  );
}
