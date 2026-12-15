import type { Metadata } from "next";
import { allMedia } from "@/lib/content";
import { feedMedia, feedRev, hiddenCodes } from "@/lib/feed";
import { FeedWatch, LiveGallery, type Feed } from "@/components/LiveFeed";

export const metadata: Metadata = { title: "Gallery · Theo Elwell" };

// Rendered for each visit, so new posts are in the page and deleted ones are not.
export const dynamic = "force-dynamic";

export default function Gallery() {
  const hidden = hiddenCodes();
  const feed: Feed = { items: feedMedia(), rev: feedRev() };
  return (
    <section className="px-5 pb-24 pt-28 sm:px-8 lg:px-12 lg:pt-36">
      <FeedWatch initial={feed} />
      <LiveGallery base={allMedia.filter((m) => !hidden.has(m.postShortcode))} initial={feed} />
    </section>
  );
}
