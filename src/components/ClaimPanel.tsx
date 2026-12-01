"use client";

import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/ui";
import { fmtCompact } from "@/lib/format";

type Claim = {
  id: number;
  status: string;
  monthlyStreams: number;
  monthsCovered: number;
  monthly: { month: string; streams: number }[];
  byStore: { store: string; streams: number }[];
  note: string | null;
  submittedAt: number;
};

type User = { id: number; isGuest: boolean } | null;

/**
 * "This is me": an independent artist's route to a listing sized from their
 * own numbers. They upload their DistroKid report; the file is read for
 * stream counts and discarded; the venue owner approves; the listing moves
 * to the verified size with its price held. Nothing here is automatic, on
 * purpose: a report is a claim about a real person's audience.
 */
export function ClaimPanel({
  artistId,
  artistName,
  verifiedStreams,
}: {
  artistId: number;
  artistName: string;
  verifiedStreams: number | null;
}) {
  const [user, setUser] = useState<User | undefined>(undefined);
  const [mine, setMine] = useState<Claim[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stop = false;
    fetch("/api/auth")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((j: { user: User }) => {
        if (stop) return;
        setUser(j.user ?? null);
        if (j.user && !j.user.isGuest) {
          fetch("/api/claims")
            .then((r) => (r.ok ? r.json() : { claims: [] }))
            .then((c: { claims: (Claim & { artistId: number })[] }) => {
              if (!stop) setMine((c.claims ?? []).filter((x) => x.artistId === artistId));
            })
            .catch(() => {});
        }
      })
      .catch(() => !stop && setUser(null));
    return () => {
      stop = true;
    };
  }, [artistId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMsg({ ok: false, text: "Choose the report file first." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.set("artistId", String(artistId));
      form.set("file", file);
      const res = await fetch("/api/claims", { method: "POST", body: form });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: j.error ?? `Upload failed (${res.status}).` });
      } else {
        setMine((xs) => [j.claim, ...xs]);
        setMsg({
          ok: true,
          text: `Read ${j.claim.monthsCovered} months: about ${fmtCompact(j.claim.monthlyStreams)} streams a month. The venue owner will check it; the listing moves to that size once approved.`,
        });
        if (fileRef.current) fileRef.current.value = "";
      }
    } catch {
      setMsg({ ok: false, text: "Upload failed. Check the connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const pending = mine.find((c) => c.status === "pending");
  const latest = mine[0];

  return (
    <Panel title="Claim this listing" right={<span className="label">independent artists</span>} bodyClass="p-4">
      {verifiedStreams ? (
        <p className="mb-3 text-xs leading-relaxed text-fg-dim">
          <span className="text-up">Verified.</span> This listing opens at {fmtCompact(verifiedStreams)} streams a
          month from an approved distributor report.
        </p>
      ) : null}
      <p className="text-xs leading-relaxed text-fg-dim">
        If you are {artistName} and you distribute through DistroKid, your real streams can set this
        listing&apos;s size instead of an estimate. In DistroKid go to <span className="text-fg">Bank › Download bank details</span>,
        upload the .tsv file here, and the venue owner will review it.
      </p>
      <p className="mt-2 text-xs leading-relaxed text-fg-mute">
        The file is read for stream counts by month and by store and then discarded. Earnings, ISRCs
        and countries are not kept. The report is only accepted when its Artist column names this
        listing.
      </p>

      {user === undefined ? null : user === null ? (
        <p className="mt-3 text-xs text-fg-mute">Sign in with an account to upload a report.</p>
      ) : user.isGuest ? (
        <p className="mt-3 text-xs text-fg-mute">Guest sessions cannot claim a listing; create an account first.</p>
      ) : pending ? (
        <div className="mt-3 border border-line-2 p-3 text-xs">
          <div className="label mb-1">Waiting for review</div>
          <p className="text-fg-dim">
            About {fmtCompact(pending.monthlyStreams)} streams a month over {pending.monthsCovered} months, submitted{" "}
            {new Date(pending.submittedAt).toLocaleDateString("en-GB")}.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            ref={fileRef}
            type="file"
            accept=".tsv,.txt,.csv,text/tab-separated-values,text/plain"
            className="text-xs text-fg-dim file:mr-3 file:border file:border-line-2 file:bg-transparent file:px-2 file:py-1 file:text-xs file:text-fg"
          />
          <button
            type="submit"
            disabled={busy}
            className="label border border-line-2 px-3 py-1.5 hover:border-accent hover:text-accent disabled:opacity-50"
          >
            {busy ? "Reading…" : "Upload report"}
          </button>
        </form>
      )}

      {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-up" : "text-down"}`}>{msg.text}</p>}

      {latest && latest.status !== "pending" && (
        <p className="mt-3 text-xs text-fg-mute">
          Last claim {latest.status}
          {latest.note ? `: ${latest.note}` : ""}.
        </p>
      )}
    </Panel>
  );
}
