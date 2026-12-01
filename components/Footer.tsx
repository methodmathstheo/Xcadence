import { profile } from "@/lib/content";

const L = "hover:text-acid transition-colors";

export default function Footer() {
  return (
    <footer className="border-t hairline px-5 pb-8 pt-12 sm:px-8 lg:px-12">
      <div className="grid gap-10 lg:grid-cols-12">
        <p className="display text-[18vw] leading-[0.82] sm:text-[12vw] lg:col-span-6 lg:text-[8vw]">
          Theo
          <br />
          Elwell
        </p>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-6 lg:pt-3">
          <div>
            <p className="mono mb-4">Build</p>
            <ul className="space-y-2 text-sm">
              <li><a className={L} href={profile.xcadence} target="_blank" rel="noreferrer">xcadencemusic.ai ↗</a></li>
              <li><a className={L} href="https://www.methodmaths.info/start" target="_blank" rel="noreferrer">methodmaths.info ↗</a></li>
              <li><a className={L} href="/#websites">Websites for others ↓</a></li>
            </ul>
          </div>
          <div>
            <p className="mono mb-4">Follow</p>
            <ul className="space-y-2 text-sm">
              <li><a className={L} href={profile.instagram} target="_blank" rel="noreferrer">Instagram ↗</a></li>
              <li><a className={L} href={profile.tiktok} target="_blank" rel="noreferrer">TikTok ↗</a></li>
              <li><a className={L} href={profile.linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a></li>
              <li><a className={L} href="https://www.instagram.com/prodtagyourit/" target="_blank" rel="noreferrer">@prodtagyourit ↗</a></li>
            </ul>
          </div>
          <div>
            <p className="mono mb-4">Contact</p>
            <ul className="space-y-2 text-sm">
              <li><a className={L} href={profile.linkedin} target="_blank" rel="noreferrer">LinkedIn · Theodore Elwell ↗</a></li>
              <li><a className={L} href={profile.instagram} target="_blank" rel="noreferrer">DM @theoelwell ↗</a></li>
            </ul>
            <p className="mono mt-4">Essex · Notts / Loughborough · London</p>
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
