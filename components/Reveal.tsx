"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Adds .in to any .reveal element as it scrolls into view, including ones added to the page later. */
export default function Reveal() {
  const path = usePathname();
  useEffect(() => {
    const all = () => Array.from(document.querySelectorAll<HTMLElement>(".reveal:not(.in)"));
    if (!("IntersectionObserver" in window)) {
      all().forEach((e) => e.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    all().forEach((e) => io.observe(e));
    // Items that arrive after the first paint (the live feed) need watching too.
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.classList.contains("reveal") && !n.classList.contains("in")) io.observe(n);
          n.querySelectorAll<HTMLElement>(".reveal:not(.in)").forEach((e) => io.observe(e));
        });
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [path]);
  return null;
}
