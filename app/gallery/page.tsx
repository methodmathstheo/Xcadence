import type { Metadata } from "next";
import { allMedia } from "@/lib/content";
import { LiveGallery } from "@/components/LiveFeed";

export const metadata: Metadata = { title: "Gallery · Theo Elwell" };

export default function Gallery() {
  return (
    <section className="px-5 pb-24 pt-28 sm:px-8 lg:px-12 lg:pt-36">
      <LiveGallery base={allMedia} />
    </section>
  );
}
