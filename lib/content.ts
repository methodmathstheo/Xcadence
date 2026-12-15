import fs from "node:fs";
import path from "node:path";
import instagram from "@/content/instagram.json";

export type Media = {
  file: string;
  poster?: string;
  video: boolean;
  alt: string;
  remote: string;
};

export type Post = {
  shortcode: string;
  url: string;
  date: string;
  location: string | null;
  caption: string;
  likes: number | null;
  venueId: string | null;
  media: Media[];
};

export type Venue = {
  id: string;
  name: string;
  location: string;
  handle: string | null;
  event: string;
  dates: string[];
  note: string;
};

export type ResolvedMedia = Media & {
  /** URL to use for the still image (local if downloaded, otherwise Instagram CDN) */
  src: string;
  /** URL of a playable video file if one exists locally, otherwise null */
  videoSrc: string | null;
  /** Smaller version for grids; `src` stays the full-resolution file. */
  thumb?: string;
  postShortcode: string;
  postUrl: string;
  caption: string;
  date: string;
  location: string | null;
  /** Play count, for posts that publish one (TikTok). */
  plays?: number | null;
};

const publicDir = path.join(process.cwd(), "public");

function existsLocally(p: string) {
  try {
    return fs.existsSync(path.join(publicDir, p));
  } catch {
    return false;
  }
}

export const profile = instagram.profile;

export const posts: Post[] = (instagram.posts as Post[]).slice().sort((a, b) => (a.date < b.date ? 1 : -1));

export function resolveMedia(post: Post, m: Media): ResolvedMedia {
  // Media is served by app/media/instagram/[file]/route.ts from the persistent volume
  // (or from public/ when a copy is committed there). Never from Instagram's expiring CDN.
  const src = m.video ? m.poster ?? m.file : m.file;
  const videoSrc = m.video ? m.file : null;
  return {
    ...m,
    src,
    videoSrc,
    postShortcode: post.shortcode,
    postUrl: post.url,
    caption: post.caption,
    date: post.date,
    location: post.location,
  };
}

export const allMedia: ResolvedMedia[] = posts.flatMap((p) => p.media.map((m) => resolveMedia(p, m)));

export function avatarSrc() {
  return profile.avatar;
}

/** Hand-picked hero and featured items (post shortcode + 1-based media index). */
export const featured: Array<[string, number]> = [
  ["DgA_sRoIRsX", 1],
  ["DgGzpoOiPFk", 1],
  ["De0dVkziGgb", 1],
  ["DgFABUFCCMq", 1],
  ["DIZ_9Nyo7Le", 1],
  ["Df0ig2mImlL", 1],
  ["DgDazybxb8P", 1],
  ["De0dVkziGgb", 4],
];

export function featuredMedia(): ResolvedMedia[] {
  return featured
    .map(([code, i]) => {
      const p = posts.find((x) => x.shortcode === code);
      const m = p?.media[i - 1];
      return p && m ? resolveMedia(p, m) : null;
    })
    .filter((x): x is ResolvedMedia => !!x);
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", opts);
}
