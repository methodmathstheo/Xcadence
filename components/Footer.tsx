import { profile } from "@/lib/content";

export default function Footer() {
  return (
    <footer className="border-t hairline px-5 pb-8 pt-12 sm:px-8 lg:px-12">
      <div className="grid gap-10 lg:grid-cols-12">
        <p className="display text-[18vw] leading-[0.82] sm:text-[12vw] lg:col-span-7 lg:text-[8vw]">
          Theo
          <br />
          Elwell
        </p>
        <div className="grid grid-cols-2 gap-8 lg:col-span-5 lg:pt-3">
          <div>
            <p className="mono mb-4">Build</p>
            <ul className="space-y-2 text-sm">
              <li><a className="hover:text-acid transition-colors" href={profile.xcadence} target="_blank" rel="noreferrer">xcadencemusic.ai ↗</a></li>
              <li><a className="hover:text-acid transition-colors" href="https://methodmaths.info" target="_blank" rel="noreferrer">methodmaths.info ↗</a></li>
            </ul>
          </div>
          <div>
            <p className="mono mb-4">Contact</p>
            <a className="text-sm hover:text-acid transition-colors" href={profile.instagram} target="_blank" rel="noreferrer">DM @theoelwell ↗</a>
            <p className="mono mt-4">Leigh-on-Sea · London · Loughborough</p>
          </div>
        </div>
      </div>
      <div className="mono mt-14 flex flex-col gap-1 sm:flex-row sm:justify-between" style={{ color: "var(--color-bone-3)" }}>
        <span>© {new Date().getFullYear()} Theo Elwell</span>
        <span>The St(art) · 03.03.27</span>
      </div>
    </footer>
  );
}
