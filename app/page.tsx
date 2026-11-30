import Link from "next/link";
import { featuredMedia, posts, profile, resolveMedia } from "@/lib/content";
import FeaturedStrip from "@/components/FeaturedStrip";
import Ticker from "@/components/Ticker";
import Socials from "@/components/Socials";
import AlbumCover from "@/components/AlbumCover";

function Section({ n, title, children, id }: { n: string; title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-16 border-t hairline px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="flex items-baseline gap-4 lg:col-span-3 lg:block">
          <span className="mono reveal">{n}</span>
          <h2 className="display reveal text-4xl sm:text-5xl lg:mt-2 lg:text-6xl">{title}</h2>
        </div>
        <div className="lg:col-span-9">{children}</div>
      </div>
    </section>
  );
}

const work = [
  { name: "Xcadence", role: "Founder", year: "2026 to now", href: "https://xcadencemusic.ai", text: "A simulated exchange for artist royalty shares. Automated market maker, 398 listed artists, a quant lab with Monte Carlo, survival analysis and DCF. Designed and built end to end." },
  { name: "Methodmaths", role: "Chief Operations Officer", year: "2025 to now", href: "https://methodmaths.info", text: "Self-marking maths practice from KS1 to GCSE and 11+. Led the move into direct-to-consumer: schools, conferences and Meta ads, plus AI features that point students at the topics they most need." },
  { name: "Ascend Markets", role: "Co-founder", year: "2026", href: null, text: "A weekly markets blog covering FX, equities, bonds, options and futures." },
  { name: "LQDF", role: "Website and quant models", year: "2026", href: null, text: "Loughborough Quantitative & Discretionary Fund, a student-run paper trading fund. Built the site, member logins and the fund's quant models." },
  { name: "99 Regent Street", role: "Promoter", year: "2026", href: null, text: "Promoter for the Mayfair nightclub. Guest list and tables." },
  { name: "Method Music", role: "Founder", year: "2026", href: "https://www.instagram.com/methodmusicessex/", text: "House, rap and RnB events across London and Essex." },
  { name: "prodtagyourit", role: "Producer", year: "2025 to now", href: "https://www.instagram.com/prodtagyourit/", text: "Beats and production. Debut album The St(art) lands 03.03.27." },
  { name: "Websites", role: "Design and build", year: "2026", href: "https://henryhamilton-web-production.up.railway.app", text: "Sites for DJs, creators and local businesses, including house DJ Henry Hamilton." },
];

export default function Home() {
  const heroPost = posts.find((p) => p.shortcode === "DgA_sRoIRsX")!;
  const hero = resolveMedia(heroPost, heroPost.media[0]);
  const feat = featuredMedia();
  const ticker = ["Xcadencemusic.ai", "Methodmaths", "The St(art) 03.03.27", "99 Regent Street", "Method Music", "prodtagyourit", "Ascend Markets", "LQDF"];
  const sc = `https://w.soundcloud.com/player/?url=${encodeURIComponent(profile.soundcloudProfile)}&color=%23ff2d2d&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`;

  return (
    <>
      {/* Hero */}
      <section className="grain vignette relative flex min-h-[100svh] flex-col justify-end overflow-hidden">
        <div className="absolute inset-y-0 right-0 w-full lg:w-[46%]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={hero.src} alt="Theo Elwell" className="h-full w-full object-cover object-top" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-transparent" />
          <div className="absolute inset-0 hidden bg-gradient-to-r from-ink via-transparent to-transparent lg:block" />
        </div>
        <div className="relative px-5 pb-6 sm:px-8 lg:px-12 lg:pb-8">
          <div className="rise rise-1 mb-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="mono flex items-center gap-2 !text-bone">
              <span className="pulse inline-block h-2 w-2 rounded-full bg-acid" />
              The St(art) · 03.03.27
            </span>
            <span className="mono">Founder</span>
            <span className="mono">Producer</span>
            <span className="mono">Promoter</span>
            <span className="mono">Leigh-on-Sea / London</span>
          </div>
          <h1 className="display rise rise-2 text-[26vw] text-bone sm:text-[20vw] lg:text-[17vw]">
            Theo
            <br />
            Elwell
          </h1>
          <div className="rise rise-3 mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
            <a href={profile.xcadence} target="_blank" rel="noreferrer" className="mono inline-flex items-center gap-3 bg-acid px-5 py-3 !text-ink transition-opacity hover:opacity-85">
              Try xcadencemusic.ai →
            </a>
            <a href="#work" className="mono hover:text-bone transition-colors">Work</a>
            <a href="#music" className="mono hover:text-bone transition-colors">Music</a>
            <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono hover:text-bone transition-colors">@theoelwell</a>
          </div>
        </div>
        <Ticker items={ticker} className="relative mt-6 bg-ink/70 backdrop-blur-sm" />
      </section>

      {/* About */}
      <Section n="01" title="About">
        <p className="reveal max-w-3xl text-2xl leading-[1.25] text-bone sm:text-3xl lg:text-[2.6rem] lg:leading-[1.15]">
          I build things and put them in front of people: a music royalties exchange, a maths platform, club nights, websites and records.
        </p>
        <p className="reveal mt-8 max-w-xl text-base leading-relaxed text-bone-2">
          Economics at Loughborough, operations at Methodmaths, founder of Xcadence, and producing as prodtagyourit. Based between
          Leigh-on-Sea and London. If you want a website or beats, message me.
        </p>
      </Section>

      {/* Xcadence */}
      <section id="xcadence" className="scroll-mt-16 border-t hairline bg-acid px-5 py-16 text-ink sm:px-8 lg:px-12 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <p className="mono reveal !text-ink">02 · Now live · xcadencemusic.ai</p>
            <h2 className="display reveal mt-4 text-[17vw] leading-[0.82] sm:text-[12vw] lg:text-[9vw]">
              The exchange for what happens next in music.
            </h2>
          </div>
          <div className="reveal flex flex-col justify-end lg:col-span-4">
            <p className="text-lg leading-snug">
              Xcadence is a continuously running simulated exchange in artist royalty shares. Back the artists you think are about
              to blow up, with virtual currency and real market mechanics.
            </p>
            <a href={profile.xcadence} target="_blank" rel="noreferrer" className="mono mt-8 inline-flex w-fit items-center gap-3 bg-ink px-6 py-4 !text-bone transition-opacity hover:opacity-85">
              Open an account →
            </a>
            <p className="mono mt-3 !text-ink">Guest access, nothing to sign up for</p>
          </div>
        </div>
        <dl className="reveal mt-14 grid grid-cols-2 gap-y-8 border-t border-ink/25 pt-8 lg:grid-cols-4">
          {[["398", "artists listed"], ["36", "months of history"], ["32", "algorithmic traders"], ["100K", "opening credits"]].map(([n, l]) => (
            <div key={l}>
              <dt className="display text-5xl sm:text-6xl">{n}</dt>
              <dd className="mono mt-2 !text-ink">{l}</dd>
            </div>
          ))}
        </dl>
        <p className="mono mt-8 !text-ink opacity-70">Simulation only. Virtual currency, not a financial product.</p>
      </section>

      {/* Work */}
      <Section n="03" title="Work" id="work">
        <ol>
          {work.map((w, i) => (
            <li key={w.name} className="reveal grid gap-2 border-b hairline py-6 sm:grid-cols-12 sm:gap-6" style={{ transitionDelay: `${i * 50}ms` }}>
              <div className="sm:col-span-5">
                {w.href ? (
                  <a href={w.href} target="_blank" rel="noreferrer" className="display text-3xl hover:text-acid transition-colors sm:text-4xl">{w.name} ↗</a>
                ) : (
                  <span className="display text-3xl sm:text-4xl">{w.name}</span>
                )}
                <p className="mono mt-2">{w.role} · {w.year}</p>
              </div>
              <p className="text-sm leading-relaxed text-bone-2 sm:col-span-7 sm:pt-2">{w.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* Music */}
      <Section n="04" title="Music" id="music">
        <div className="grid gap-10 lg:grid-cols-9">
          <div className="reveal lg:col-span-4">
            <AlbumCover />
          </div>
          <div className="reveal flex flex-col justify-between lg:col-span-5">
            <div>
              <p className="mono">Debut album · THEOELWELL</p>
              <p className="display mt-3 text-6xl sm:text-7xl">The St<span className="text-acid">(art)</span></p>
              <p className="display mt-2 text-3xl text-bone-2">03.03.27</p>
              <p className="mt-6 max-w-md text-bone-2">Made in Old Leigh, Leigh-on-Sea. More soon.</p>
            </div>
            <a href="https://www.instagram.com/prodtagyourit/" target="_blank" rel="noreferrer" className="mono mt-8 inline-block hover:text-acid transition-colors">Follow @prodtagyourit for previews →</a>
          </div>
        </div>
        <div className="reveal mt-14">
          <p className="mono mb-4">SoundCloud · 18 tracks</p>
          <div className="overflow-hidden border hairline bg-ink-2">
            <iframe title="Theo Elwell on SoundCloud" width="100%" height="380" scrolling="no" frameBorder="no" allow="autoplay" loading="lazy" src={sc} />
          </div>
        </div>
        <div className="reveal mt-14">
          <div className="mb-4 flex items-end justify-between">
            <p className="mono">Playlists · Spotify</p>
            <a href={profile.spotifyProfile} target="_blank" rel="noreferrer" className="mono hover:text-acid transition-colors">All playlists →</a>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {profile.spotifyPlaylists.map((id) => (
              <iframe key={id} title={`Spotify playlist ${id}`} src={`https://open.spotify.com/embed/playlist/${id}?theme=0`} width="100%" height="152" frameBorder="0" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style={{ borderRadius: 12 }} />
            ))}
          </div>
        </div>
      </Section>

      {/* Selected */}
      <section className="border-t hairline px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="mb-8 flex items-end justify-between">
          <div className="flex items-baseline gap-4">
            <span className="mono reveal">05</span>
            <h2 className="display reveal text-4xl sm:text-5xl lg:text-6xl">Selected</h2>
          </div>
          <Link href="/gallery" className="mono reveal hover:text-acid transition-colors">Full gallery →</Link>
        </div>
        <FeaturedStrip items={feat} />
      </section>

      {/* Follow */}
      <Section n="06" title="Follow" id="follow">
        <Socials />
      </Section>
    </>
  );
}
