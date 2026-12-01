import fs from "node:fs";
import path from "node:path";
import { FIGURES, PUSHED_FILE, getLiveStats, type Figure } from "@/lib/live";

// GET: the follower and view figures the Follow section shows, live where the source allows it.
// POST (needs INGEST_KEY): store freshly read figures on the volume, for sources the server cannot read itself.

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await getLiveStats(), { headers: { "Cache-Control": "public, max-age=30" } });
}

export async function POST(req: Request) {
  const key = process.env.INGEST_KEY;
  if (!key || req.headers.get("x-ingest-key") !== key) return new Response("Forbidden", { status: 403 });
  const body = (await req.json().catch(() => null)) as { figures?: Record<string, unknown> } | null;
  const figures: Partial<Record<Figure, number>> = {};
  for (const k of FIGURES) {
    const v = body?.figures?.[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) figures[k] = Math.round(v);
  }
  if (Object.keys(figures).length === 0) return new Response("No figures", { status: 400 });
  let previous: Partial<Record<Figure, number>> = {};
  try {
    previous = JSON.parse(fs.readFileSync(PUSHED_FILE, "utf8")).figures ?? {};
  } catch {}
  const saved = { capturedAt: new Date().toISOString().slice(0, 10), figures: { ...previous, ...figures } };
  fs.mkdirSync(path.dirname(PUSHED_FILE), { recursive: true });
  fs.writeFileSync(PUSHED_FILE, JSON.stringify(saved));
  return Response.json({ ok: true, ...saved });
}
