import fs from "node:fs";
import path from "node:path";
import { hiddenCodes } from "@/lib/feed";

// Serves site media from the Railway volume (MEDIA_DIR), falling back to public/.
// Supports HTTP Range requests so videos stream and seek properly (Safari requires this).
// A post that has been deleted from Instagram is not served any more, even by its direct address.

export const dynamic = "force-dynamic";

const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4" };

function locate(name: string): string | null {
  for (const dir of [MEDIA_DIR, path.join(process.cwd(), "public/media/instagram")]) {
    const p = path.join(dir, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = path.basename(file);
  const type = TYPES[path.extname(name).toLowerCase()];
  // Files are named <post shortcode>_<n>.<ext>
  const gone = hiddenCodes().has(name.replace(/_\d+\.[A-Za-z0-9]+$/, ""));
  const p = type && !gone ? locate(name) : null;
  if (!p) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const stat = fs.statSync(p);
  const size = stat.size;
  const modified = new Date(Math.floor(stat.mtimeMs / 1000) * 1000);
  // Kept for a day, then re-checked: a post can be deleted, so nothing here is cached for good.
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "Last-Modified": modified.toUTCString(),
  };
  const since = Date.parse(req.headers.get("if-modified-since") || "");
  if (!req.headers.get("range") && Number.isFinite(since) && since >= modified.getTime()) return new Response(null, { status: 304, headers });

  const range = req.headers.get("range");
  const m = range?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? parseInt(m[1], 10) : Math.max(0, size - parseInt(m[2] || "0", 10));
    const end = m[1] && m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const stream = fs.createReadStream(p, { start, end });
    return new Response(stream as unknown as ReadableStream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = fs.createReadStream(p);
  return new Response(stream as unknown as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
