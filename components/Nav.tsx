"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/#work", label: "Work" },
  { href: "/#xcadence", label: "Xcadence" },
  { href: "/#music", label: "Music" },
  { href: "/gallery", label: "Gallery" },
  { href: "/#follow", label: "Follow" },
];

export default function Nav() {
  const path = usePathname();
  return (
    <header className="fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-ink/80 to-transparent">
      <nav className="flex items-center justify-between px-5 py-4 sm:px-8 lg:px-12">
        <Link href="/" className="display text-2xl leading-none text-bone">TE</Link>
        <ul className="flex items-center gap-3 sm:gap-7">
          {tabs.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="mono transition-colors duration-300 hover:text-bone" style={path === t.href ? { color: "var(--color-acid)" } : undefined}>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
