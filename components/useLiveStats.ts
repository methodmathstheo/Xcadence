"use client";

import { useEffect, useState } from "react";
import type { LiveStats } from "@/lib/live";

/* One shared read of /api/stats for every component on the page, refreshed each minute while the tab is visible. */
let current: LiveStats | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(s: LiveStats) => void>();

async function load() {
  try {
    const r = await fetch("/api/stats", { cache: "no-store" });
    if (!r.ok) return;
    current = (await r.json()) as LiveStats;
    listeners.forEach((f) => f(current!));
  } catch {
    // Offline or blocked: the page keeps showing the figures it already has.
  }
}

/** `initial` is what the server knew when it sent the page, so the first paint already shows current figures. */
export function useLiveStats(initial?: LiveStats | null): LiveStats | null {
  const [stats, setStats] = useState<LiveStats | null>(current ?? initial ?? null);
  useEffect(() => {
    listeners.add(setStats);
    if (!timer) {
      void load();
      timer = setInterval(() => {
        if (!document.hidden) void load();
      }, 60_000);
    }
    return () => {
      listeners.delete(setStats);
      if (listeners.size === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return stats;
}
