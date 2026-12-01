import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { engine } from "@/lib/engine/engine";
import { currentOwner } from "@/lib/auth/owner";
import { limited, readJson } from "@/lib/http/limits";
import { parseDistroKidReport } from "@/lib/claims/distrokid";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A DistroKid report for a few years of releases is a few megabytes at most. */
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

/**
 * Claims: an artist's own distributor report, as the figure their listing
 * should open at.
 *
 * POST uploads a report for a listing (signed-in accounts, not guests). The
 * file is parsed and discarded; only the stream counts by month and store,
 * and the artist names the report carries, are kept for the owner to look
 * at. GET lists claims — all of them for the owner, their own for anyone
 * else. PATCH is the owner's decision; approving moves the listing to the
 * verified size at once.
 */
export async function POST(req: Request) {
  const { user } = await currentOwner();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.isGuest) return NextResponse.json({ error: "Guest accounts cannot claim a listing. Create an account first." }, { status: 403 });
  const slow = limited(req, "claims", user.id);
  if (slow) return slow;

  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES + 4096) {
    return NextResponse.json({ error: "That file is too large. A DistroKid report is a few megabytes at most." }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected a multipart form with a file." }, { status: 400 });
  }
  const artistId = Number(form.get("artistId"));
  const file = form.get("file");
  if (!Number.isInteger(artistId) || !(file instanceof File)) {
    return NextResponse.json({ error: "Pick a listing and a report file." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "That file is too large. A DistroKid report is a few megabytes at most." }, { status: 413 });
  }

  const w = await engine.ensureLoaded();
  const a = w.artists.get(artistId);
  if (!a) return NextResponse.json({ error: "No such listing." }, { status: 404 });
  if (!a.active) return NextResponse.json({ error: "That listing has been delisted." }, { status: 409 });

  const open = await prisma.claim.findFirst({ where: { artistId, userId: user.id, status: "pending" }, select: { id: true } });
  if (open) return NextResponse.json({ error: "You already have a claim waiting on this listing." }, { status: 409 });

  const parsed = parseDistroKidReport(await file.arrayBuffer(), a.name);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const claim = await prisma.claim.create({
    data: {
      artistId,
      userId: user.id,
      provider: "distrokid",
      reportArtists: JSON.stringify(parsed.reportArtists),
      monthsCovered: parsed.monthsCovered,
      monthly: JSON.stringify(parsed.monthly),
      monthlyStreams: parsed.monthlyStreams,
      byStore: JSON.stringify(parsed.byStore),
      status: "pending",
      submittedAt: Date.now(),
    },
  });
  console.log(`[claims] #${claim.id} ${a.name} by user ${user.id}: ${parsed.monthlyStreams} streams/month over ${parsed.monthsCovered} months`);
  return NextResponse.json({ ok: true, claim: present(claim, a.name, user.displayName) });
}

export async function GET() {
  const { user, owner } = await currentOwner();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const rows = await prisma.claim.findMany({
    where: owner ? {} : { userId: user.id },
    orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
    take: 200,
    include: { artist: { select: { name: true } }, user: { select: { displayName: true, email: true } } },
  });
  return NextResponse.json({
    owner,
    claims: rows.map((c) => ({
      ...present(c, c.artist.name, c.user.displayName),
      // Who uploaded it is the owner's business alone.
      email: owner ? c.user.email : undefined,
    })),
  });
}

export async function PATCH(req: Request) {
  const { user, owner } = await currentOwner();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!owner) return NextResponse.json({ error: "Only the venue owner decides claims." }, { status: 403 });
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const id = Number(body.body.id);
  const action = body.body.action;
  const note = typeof body.body.note === "string" ? body.body.note.slice(0, 300) : null;
  if (!Number.isInteger(id) || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "id and action (approve | reject) are required." }, { status: 400 });
  }
  const claim = await prisma.claim.findUnique({ where: { id }, include: { artist: { select: { name: true } } } });
  if (!claim) return NextResponse.json({ error: "No such claim." }, { status: 404 });
  if (claim.status !== "pending") return NextResponse.json({ error: `Already ${claim.status}.` }, { status: 409 });

  if (action === "reject") {
    const updated = await prisma.claim.update({ where: { id }, data: { status: "rejected", note, decidedAt: Date.now() } });
    return NextResponse.json({ ok: true, claim: present(updated, claim.artist.name, null) });
  }

  const moved = await engine.verifyListing(claim.artistId, claim.monthlyStreams, claim.userId);
  if (!moved) return NextResponse.json({ error: "That listing is no longer live, so it cannot be resized." }, { status: 409 });
  const updated = await prisma.claim.update({ where: { id }, data: { status: "approved", note, decidedAt: Date.now() } });
  // Any other claim waiting on the same listing is overtaken by this one.
  await prisma.claim.updateMany({
    where: { artistId: claim.artistId, status: "pending", id: { not: id } },
    data: { status: "rejected", note: "Superseded by an approved claim.", decidedAt: Date.now() },
  });
  console.log(`[claims] #${id} approved: ${claim.artist.name} ${Math.round(moved.before)} → ${Math.round(moved.after)} listeners`);
  return NextResponse.json({ ok: true, claim: present(updated, claim.artist.name, null), moved });
}

type ClaimRow = {
  id: number; artistId: number; userId: number; provider: string; reportArtists: string;
  monthsCovered: number; monthly: string; monthlyStreams: number; byStore: string;
  status: string; note: string | null; submittedAt: number; decidedAt: number | null;
};

function present(c: ClaimRow, artistName: string, by: string | null) {
  return {
    id: c.id,
    artistId: c.artistId,
    artistName,
    by,
    provider: c.provider,
    reportArtists: parse(c.reportArtists, []),
    monthsCovered: c.monthsCovered,
    monthly: parse(c.monthly, []),
    monthlyStreams: c.monthlyStreams,
    byStore: parse(c.byStore, []),
    status: c.status,
    note: c.note,
    submittedAt: c.submittedAt,
    decidedAt: c.decidedAt,
  };
}

function parse<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
