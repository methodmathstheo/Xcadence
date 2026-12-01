const tabs = [
  { href: "/#work", label: "Work", cls: "" },
  { href: "/#xcadence", label: "Xcadence", cls: "" },
  { href: "/#websites", label: "Sites", cls: "hidden sm:block" },
  { href: "/#methodmaths", label: "Maths", cls: "hidden md:block" },
  { href: "/#dj", label: "DJ", cls: "" },
  { href: "/#music", label: "Music", cls: "" },
  { href: "/gallery", label: "Gallery", cls: "hidden sm:block" },
  { href: "/#follow", label: "Follow", cls: "" },
  { href: "https://www.linkedin.com/in/theodoreelwell", label: "LinkedIn ↗", cls: "hidden lg:block" },
];

/* Plain anchors on purpose: every item is a section of the home page, its own page, or an outside profile. */
export default function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-ink/85 to-transparent">
      {/* Softens whatever scrolls underneath so the links stay readable; fades out with the gradient. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_45%,transparent)]" />
      <nav className="flex items-center justify-between px-5 py-4 sm:px-8 lg:px-12">
        <a href="/" className="display text-2xl leading-none text-bone">TE</a>
        <ul className="flex items-center gap-3 sm:gap-7">
          {tabs.map((t) => (
            <li key={t.href} className={t.cls}>
              <a href={t.href} {...(t.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} className="mono !text-bone/80 transition-colors duration-300 hover:!text-bone">{t.label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
