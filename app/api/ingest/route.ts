import fs from "node:fs";
import path from "node:path";

// Private upload endpoint used to load Henry's Instagram media onto the Railway volume.
// Requires the INGEST_KEY secret; does nothing if it is unset.

export const dynamic = "force-dynamic";

const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const ALLOWED = /^[A-Za-z0-9_-]+\.(jpg|mp4)$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-ingest-key",
};

function authorised(req: Request) {
  const key = process.env.INGEST_KEY;
  return !!key && req.headers.get("x-ingest-key") === key;
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Forbidden", { status: 403, headers: cors });
  const files = fs.existsSync(MEDIA_DIR) ? fs.readdirSync(MEDIA_DIR) : [];
  const list = files.map((f) => ({ f, size: fs.statSync(path.join(MEDIA_DIR, f)).size }));
  return Response.json({ dir: MEDIA_DIR, count: files.length, files: list }, { headers: cors });
}

export async function POST(req: Request) {
  if (!authorised(req)) return new Response("Forbidden", { status: 403, headers: cors });
  const name = new URL(req.url).searchParams.get("name") || "";
  if (!ALLOWED.test(name)) return new Response("Bad name", { status: 400, headers: cors });
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length < 1000) return new Response("Empty", { status: 400, headers: cors });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.writeFileSync(path.join(MEDIA_DIR, name), buf);
  return Response.json({ ok: true, name, bytes: buf.length }, { headers: cors });
}
