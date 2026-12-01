"use client";

import { useCallback, useEffect, useState } from "react";
import { ArtistLink, Panel } from "@/components/ui";
import { fmtCompact } from "@/lib/format";

type Claim = {
  id: number;
  artistId: number;
  artistName: string;
  by: string | null;
  email?: string;
  provider: string;
  reportArtists: string[];
  monthsCovered: number;
  monthly: { month: string; streams: number }[];
  monthlyStreams: number;
  byStore: { store: string; streams: number }[];
  status: string;
  note: string | null;
  submittedAt: number;
  decidedAt: number | null;
};

/**
 * The owner's queue of distributor-report claims. Approving one moves the
 * listing to the verified size at once; the price is held and the market
 * reacts from there. What the owner sees is the whole of what was kept from
 * the upload.
 */
export function ClaimsDesk() {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/claims")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { claims: Claim[] }) => setClaims(j.claims ?? []))
      .catch(() => setClaims([]));
  }, []);
  useEffect(load, [load]);

  async function decide(id: number, action: "approve" | "reject") {
    const note = action === "reject" ? (window.prompt("Reason (shown to the uploader, optional):") ?? "") : "";
    setBusy(id);
    setErr(null);
    try {
      const res = await fetch("/api/claims", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action, note: note || undefined }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErr(j.error ?? `Failed (${res.status}).`);
      load();
    } finally {
      setBusy(null);
    }
  }

  const pending = (claims ?? []).filter((c) => c.status === "pending");
  const decided = (claims ?? []).filter((c) => c.status !== "pending").slice(0, 20);

  return (
    <Panel
      title="Listing claims"
      right={<span className="label">{pending.length} waiting · distributor reports</span>}
      bodyClass="p-3"
    >
      {claims === null ? (
        <div className="label py-6 text-center">Loading…</div>
      ) : claims.length === 0 ? (
        <p className="py-4 text-center text-xs text-fg-mute">
          No claims yet. An artist uploads their DistroKid report from their own listing page; it
          lands here for a decision.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {pending.map((c) => (
            <ClaimCard key={c.id} c={c} busy={busy === c.id} onDecide={decide} />
          ))}
          {decided.length > 0 && (
            <div className="border-t border-line pt-2">
              <div className="label mb-1">Decided</div>
              <ul className="space-y-1 text-xs">
                {decided.map((c) => (
                  <li key={c.id} className="flex items-baseline gap-2">
                    <span className={c.status === "approved" ? "text-up" : "text-fg-mute"}>{c.status}</span>
                    <ArtistLink id={c.artistId} name={c.artistName} />
                    <span className="num text-fg-mute">{fmtCompact(c.monthlyStreams)}/mo</span>
                    {c.note && <span className="truncate text-fg-mute">{c.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {err && <p className="mt-2 text-xs text-down">{err}</p>}
    </Panel>
  );
}

function ClaimCard({ c, busy, onDecide }: { c: Claim; busy: boolean; onDecide: (id: number, a: "approve" | "reject") => void }) {
  const nameOk = c.reportArtists.some((n) => n.trim().toLowerCase() === c.artistName.trim().toLowerCase());
  const peak = Math.max(1, ...c.monthly.map((m) => m.streams));
  return (
    <div className="border border-line-2 p-3 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <ArtistLink id={c.artistId} name={c.artistName} className="text-sm" />
          <span className="label">#{c.id} · {c.provider}</span>
        </div>
        <span className="text-fg-mute">
          by {c.by ?? "?"}{c.email ? ` (${c.email})` : ""} · {new Date(c.submittedAt).toLocaleString("en-GB")}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
        <div><div className="label">Streams / month</div><div className="num text-fg">{fmtCompact(c.monthlyStreams)}</div></div>
        <div><div className="label">Months covered</div><div className="num text-fg">{c.monthsCovered}</div></div>
        <div><div className="label">Listeners if approved</div><div className="num text-fg">≈ {fmtCompact(c.monthlyStreams / 4.5)}</div></div>
        <div>
          <div className="label">Artist column</div>
          <div className={nameOk ? "text-up" : "text-down"}>{nameOk ? "names this listing" : "does not name this listing"}</div>
        </div>
      </div>

      {c.monthly.length > 0 && (
        <div className="mt-2 flex h-10 items-end gap-px" title="Streams by sale month">
          {c.monthly.slice(-24).map((m) => (
            <span
              key={m.month}
              className="flex-1 bg-cyan/60"
              style={{ height: `${Math.max(2, (m.streams / peak) * 100)}%` }}
              title={`${m.month}: ${m.streams.toLocaleString()}`}
            />
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-fg-mute">
        <span>Stores: {c.byStore.slice(0, 6).map((s) => `${s.store} ${fmtCompact(s.streams)}`).join(" · ")}</span>
      </div>
      <div className="mt-1 text-fg-mute">Report names: {c.reportArtists.slice(0, 6).join(", ")}</div>

      <div className="mt-3 flex gap-2">
        <button
          disabled={busy}
          onClick={() => onDecide(c.id, "approve")}
          className="label border border-up/60 px-3 py-1 text-up hover:bg-up/10 disabled:opacity-50"
        >
          Approve and resize
        </button>
        <button
          disabled={busy}
          onClick={() => onDecide(c.id, "reject")}
          className="label border border-line-2 px-3 py-1 hover:border-down hover:text-down disabled:opacity-50"
        >
          Reject
        </button>
      </div>
    </div>
  );
}
