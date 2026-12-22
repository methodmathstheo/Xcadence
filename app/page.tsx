import { allMedia, featuredMedia, posts, profile, resolveMedia, type ResolvedMedia } from "@/lib/content";
import { feedMedia, feedRev, hiddenCodes } from "@/lib/feed";
import { getLiveStats } from "@/lib/live";
import mm from "@/content/methodmaths.json";
import beatList from "@/content/beats.json";
import modelling from "@/content/modelling.json";
import FeaturedStrip from "@/components/FeaturedStrip";
import MediaGrid from "@/components/MediaGrid";
import Ticker from "@/components/Ticker";
import Socials, { LiveCount } from "@/components/Socials";
import LoopClip from "@/components/LoopClip";
import Artwork from "@/components/Artwork";
import XcadenceBlock from "@/components/XcadenceBlock";
import Reels from "@/components/Reels";
import Beats, { type Beat } from "@/components/Beats";
import Digitals from "@/components/Digitals";
import { FeedWatch, LatestStrip, type Feed } from "@/components/LiveFeed";

/* Rendered for each visit, from what the server knows at that moment: the posts it is following, the ones that
   have been deleted, and the latest figures. Nothing here is frozen at build time. */
export const dynamic = "force-dynamic";

/* One colour per thing, taken from The St(art) artwork:
   dark blue = Xcadence, tech and websites · purple = Methodmaths (its own brand colour) · dark green = DJ and nights · red = music.
   Pink is BYKAIZEN's own accent. Modelling is black and white. */
type Tone = "navy" | "green" | "purple" | "red" | "pink" | "bone";
const DOT: Record<Tone, string> = { navy: "bg-navy-hi", green: "bg-green-hi", purple: "bg-purple-hi", red: "bg-red-hi", pink: "bg-pink-hi", bone: "bg-bone" };
const BAR: Record<Tone, string> = { navy: "bg-album-navy", green: "bg-album-green", purple: "bg-album-purple", red: "bg-album-red", pink: "bg-album-pink", bone: "bg-bone/70" };
const TEXT: Record<Tone, string> = { navy: "!text-navy-hi", green: "!text-green-hi", purple: "!text-purple-hi", red: "!text-red-hi", pink: "!text-pink-hi", bone: "!text-bone" };
const HOVER: Record<Tone, string> = { navy: "hover:text-navy-hi", green: "hover:text-green-hi", purple: "hover:text-purple-hi", red: "hover:text-red-hi", pink: "hover:text-pink-hi", bone: "hover:text-bone-2" };

const XC = "https://xcadencemusic.ai";
const ASCEND = "https://www.ascendmarkets.co.uk";
const MM = mm.url;
const BK = "https://bykaizen.up.railway.app";

const METHOD_MUSIC = "https://www.instagram.com/methodmusicsx/";

/* `year` may be left empty where no date has been given. */
const work: { tone: Tone; name: string; role: string; year: string; href: string | null; text: string }[] = [
  { tone: "navy", name: "Xcadence", role: "Founder", year: "2026 to now", href: XC, text: "xcadencemusic.ai. A simulated exchange for artist royalty shares: an automated market maker, 398 listed artists and a quant lab. Designed and built end to end." },
  { tone: "purple", name: "Methodmaths", role: "Chief Operations Officer", year: "2025 to now", href: MM, text: "Self-marking maths practice from KS1 to GCSE and 11+. I run operations and the direct-to-consumer side." },
  { tone: "pink", name: "BYKAIZEN", role: "Co-founder · design", year: "2026", href: BK, text: "A black leather streetwear label built on kaizen, the Japanese idea of getting 1% better every day. Capsule 1 designed with Luke Carlton: crewneck, jeans, jackets, belts, a book-shaped charger and a watch. I built the site too." },
  { tone: "navy", name: "Websites", role: "Design and build for other people", year: "2026", href: "#websites", text: "Websites for other people, including the LQDF student fund, as well as my own." },
  { tone: "green", name: "DJ", role: "House, rap and RnB", year: "2026", href: "#dj", text: "Played the last set at Tape London for the album release of Irish rapper Travy (@travystop), with Static. Based across Essex, Notts / Loughborough and London." },
  { tone: "green", name: "Club promotion", role: "Promoter · London and Nottingham", year: "2026", href: "#dj", text: "Club promotion for the majority of London's Mayfair clubs, and in Nottingham for The Cell and the events Shapes and Green Room Sessions." },
  { tone: "green", name: "Method Music", role: "Founder", year: "2026", href: METHOD_MUSIC, text: "House, rap and RnB events across London and Essex." },
  { tone: "bone", name: "Modelling", role: "Model", year: "", href: "#modelling", text: "Digitals and recent shots. For bookings, message me." },
  { tone: "red", name: "The St(art)", role: "Debut album · THEOELWELL", year: "03.03.27", href: "#music", text: "Produced as prodtagyourit. Out 3 March 2027." },
  { tone: "navy", name: "Ascend Markets", role: "Co-founder", year: "2026", href: ASCEND, text: "A weekly markets blog covering FX, equities, bonds, options and futures." },
  { tone: "navy", name: "LQDF", role: "Website and quant models", year: "2026", href: null, text: "Loughborough Quantitative & Discretionary Fund, a student-run paper trading fund. Built the site, member logins and the fund's quant models." },
];

const legend: [Tone, string][] = [["navy", "Xcadence, tech and websites"], ["purple", "Methodmaths"], ["green", "DJ and nights"], ["red", "Music"], ["pink", "BYKAIZEN"], ["bone", "Modelling"]];

/* Sites shown in the Websites section. Client sites that are parked for now are simply left out of this list. */
const sites: { name: string; kind: string; bar: string; href: string | null; shot: string | null; text: string }[] = [
  { name: "BYKAIZEN", kind: "Clothing label · co-founder", bar: "bykaizen.up.railway.app", href: BK, shot: "/sites/bykaizen.jpg", text: "The Capsule 1 lookbook: an animated one-page site with product films, the idea behind the label and an email sign-up." },
  { name: "LQDF", kind: "Student fund · Loughborough", bar: "lqdf.co.uk", href: null, shot: null, text: "Public site, sign-up and member logins for the Loughborough Quantitative & Discretionary Fund." },
  { name: "Ascend Markets", kind: "Markets research · co-founder", bar: "ascendmarkets.co.uk", href: ASCEND, shot: "/sites/ascend.jpg", text: "A student-led markets research site: one story a week, sorted by desk, with the team behind it." },
];

const art = (slug: string, title: string): ResolvedMedia => ({
  file: `/artwork/${slug}.jpg`,
  video: false,
  alt: `The St(art) artwork, ${title}`,
  remote: "",
  src: `/artwork/${slug}.jpg`,
  thumb: `/artwork/${slug}-thumb.jpg`,
  videoSrc: null,
  postShortcode: `art-${slug}`,
  postUrl: "https://www.instagram.com/prodtagyourit/",
  caption: `The St(art) · ${title}`,
  date: "2027-03-03",
  location: "THEOELWELL",
});
const artwork = [
  art("rooftop", "Rooftop"),
  art("low-tide", "Low Tide"),
  art("cockle-sigil", "Cockle Sigil"),
  art("estuary-chart", "Estuary Chart"),
  art("torn-net", "Torn Net"),
  art("cockle-sheds", "Cockle Sheds"),
  art("create", "Create 98"),
  art("colour-block-type", "Colour Block"),
];

const reels = mm.reels.map((r) => ({
  id: r.id,
  title: r.title,
  file: `/reels/mm_${r.id}.mp4`,
  poster: `/reels/mm_${r.id}.jpg`,
  url: `https://www.tiktok.com/@methodmathsai/video/${r.id}`,
}));

function Section({ n, title, children, id, first = false }: { n: string; title: string; children: React.ReactNode; id?: string; first?: boolean }) {
  return (
    <section id={id} className={`scroll-mt-12 px-5 py-16 sm:px-8 lg:px-12 lg:py-24 ${first ? "" : "border-t hairline"}`}>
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

/** A browser window around a site: a screenshot where there is one, otherwise the site's name as a poster. */
function SiteFrame({ bar, name, shot }: { bar: string; name: string; shot: string | null }) {
  return (
    <div className="overflow-hidden rounded-lg border border-bone/15 bg-ink shadow-[0_30px_70px_-34px_rgba(0,0,0,0.95)] transition-colors group-hover:border-navy-hi/60">
      <div className="flex items-center gap-1.5 border-b border-bone/10 px-3 py-2">
        <span className="h-2 w-2 rounded-full bg-bone/25" />
        <span className="h-2 w-2 rounded-full bg-bone/25" />
        <span className="h-2 w-2 rounded-full bg-bone/25" />
        <span className="mono ml-2 truncate !text-[10px]">{bar}</span>
      </div>
      {shot ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shot} alt={`${name} website`} width={1280} height={800} loading="lazy" className="aspect-[16/10] w-full object-cover object-top" />
      ) : (
        <div className="dusk flex aspect-[16/10] w-full items-end p-5">
          <span className="display text-[13vw] leading-[0.82] text-bone sm:text-6xl lg:text-5xl xl:text-6xl">{name}</span>
        </div>
      )}
    </div>
  );
}

const ext = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

export default async function Home() {
  // What the server is following, and which of the site's own posts have been deleted since they were added.
  const hidden = hiddenCodes();
  const feed: Feed = { items: feedMedia(), rev: feedRev() };
  const stats = await getLiveStats();
  const up = (m: ResolvedMedia) => !hidden.has(m.postShortcode);
  const own = allMedia.filter(up);
  /** One frame of one of the site's own posts, or null if that post has been deleted. */
  const pick = (code: string, i = 0): ResolvedMedia | null => {
    const post = hidden.has(code) ? undefined : posts.find((p) => p.shortcode === code);
    const m = post?.media[i];
    return post && m ? resolveMedia(post, m) : null;
  };
  const reel = pick("DgA_sRoIRsX"); // Tape London reel; the hero loops only the club section
  const club = pick("DgGzpoOiPFk");
  const beats = ["DgVmzaoxjKy", "DgXfFHmoGhG", "Df2uU7wIy60", "DIZ_9Nyo7Le", "DH7VzfnI96p"].map((c) => pick(c)).filter((m): m is ResolvedMedia => !!m);
  const feat = featuredMedia().filter(up);
  // Digitals: files and posts listed in content/modelling.json; followed Instagram posts captioned as digitals join them in the browser.
  const digitals: ResolvedMedia[] = [
    ...(modelling.files as { file: string; alt: string }[]).map((d, i): ResolvedMedia => ({ file: d.file, video: false, alt: d.alt, remote: "", src: d.file, thumb: d.file.replace(/\.jpg$/, "-thumb.jpg"), videoSrc: null, postShortcode: `digital-${i + 1}`, postUrl: profile.instagram, caption: "", date: "", location: "Digitals" })),
    ...(modelling.posts as string[]).flatMap((code) => posts.filter((p) => p.shortcode === code && !hidden.has(code)).flatMap((p) => p.media.filter((m) => !m.video).map((m) => resolveMedia(p, m)))),
  ];
  const lead = pick(modelling.lead[0] as string, (modelling.lead[1] as number) - 1);
  const ticker = ["Xcadencemusic.ai", "Methodmaths", "BYKAIZEN", "The St(art) 03.03.27", "DJ", "Modelling", "Websites", "Tape London", "Club promotion", "Method Music", "prodtagyourit", "Ascend Markets", "LQDF"];
  const chips: [Tone, string, string][] = [["navy", "Xcadence", "#xcadence"], ["purple", "Methodmaths", "#methodmaths"], ["green", "DJ & nights", "#dj"], ["red", "The St(art)", "#music"], ["bone", "Modelling", "#modelling"]];

  return (
    <>
      <FeedWatch initial={feed} />
      {/* Hero */}
      <section className="dusk-hero grain relative flex min-h-[100svh] flex-col justify-end overflow-hidden">
        <div className="absolute inset-y-0 right-0 w-full lg:w-[44%] lg:[mask-image:linear-gradient(to_right,transparent,black_30%)]">
          {reel?.videoSrc && <LoopClip src={reel.videoSrc} poster={reel.src} start={4.2} end={9.0} className="h-full w-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/45 to-ink/20 lg:from-ink/80 lg:via-transparent lg:to-transparent" />
        </div>
        <div className="relative px-5 pb-6 sm:px-8 lg:px-12 lg:pb-8">
          <div className="rise rise-1 mb-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href="#music" className="mono flex items-center gap-2 !text-bone">
              <span className="pulse inline-block h-2 w-2 rounded-full bg-red-hi" />
              The St(art) · 03.03.27
            </a>
            <span className="mono !text-bone/80">Founder · Producer · DJ · Model · Promoter</span>
            <span className="mono !text-bone/80">Essex · Notts / Loughborough · London</span>
          </div>
          <h1 className="display rise rise-2 text-[26vw] text-bone sm:text-[20vw] lg:text-[16vw]">
            Theo
            <br />
            Elwell
          </h1>
          <div className="rise rise-3 mt-6 flex flex-wrap items-center gap-3">
            <a href={XC} target="_blank" rel="noreferrer" className="mono inline-flex items-center gap-3 bg-bone px-5 py-3 !text-ink transition-opacity hover:opacity-85">
              Try xcadencemusic.ai →
            </a>
            {chips.map(([tone, label, href]) => (
              <a key={href} href={href} className="mono inline-flex items-center gap-2 border border-bone/30 bg-ink/40 px-4 py-3 !text-bone backdrop-blur-sm transition-colors hover:border-bone">
                <span className={`inline-block h-2 w-2 rounded-full ${DOT[tone]}`} />
                {label}
              </a>
            ))}
          </div>
          <div className="rise rise-3 mt-5 flex flex-wrap gap-x-6 gap-y-2">
            <a href="/gallery" className="mono !text-bone hover:underline">All photos →</a>
            <a href={profile.linkedin} target="_blank" rel="noreferrer" className="mono !text-bone hover:underline">LinkedIn ↗</a>
            <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono !text-bone/80 hover:!text-bone">Instagram ↗</a>
            <a href={profile.tiktok} target="_blank" rel="noreferrer" className="mono !text-bone/80 hover:!text-bone">TikTok ↗</a>
          </div>
        </div>
        <Ticker items={ticker} className="relative mt-6 bg-ink/55 backdrop-blur-sm" />
      </section>

      {/* About */}
      <Section n="01" title="About" first>
        <p className="reveal max-w-3xl text-2xl leading-[1.25] text-bone sm:text-3xl lg:text-[2.6rem] lg:leading-[1.15]">
          I build things and put them in front of people: a music royalties exchange, a maths platform, club nights, records,
          a clothing label, and websites for other people.
        </p>
        <p className="reveal mt-8 max-w-xl text-base leading-relaxed text-bone-2">
          Founder of Xcadence, operations at Methodmaths, producer as prodtagyourit, DJ and club promoter, model, and an
          economics student at Loughborough. Based across Essex, Notts / Loughborough and London. If you want a website,
          beats, a set or a shoot, message me.
        </p>
        <div className="reveal mt-6 flex flex-wrap gap-x-6 gap-y-2">
          <a href={profile.linkedin} target="_blank" rel="noreferrer" className="mono hover:text-bone">LinkedIn ↗</a>
          <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono hover:text-bone">Instagram ↗</a>
          <a href={profile.tiktok} target="_blank" rel="noreferrer" className="mono hover:text-bone">TikTok ↗</a>
        </div>
      </Section>

      {/* Work */}
      <Section n="02" title="Work" id="work">
        <ul className="reveal mb-6 flex flex-wrap gap-x-6 gap-y-2">
          {legend.map(([tone, label]) => (
            <li key={label} className="mono flex items-center gap-2">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${DOT[tone]}`} />
              {label}
            </li>
          ))}
        </ul>
        <ol>
          {work.map((w, i) => (
            <li key={w.name} className="reveal relative grid gap-2 border-b hairline py-6 pl-5 sm:grid-cols-12 sm:gap-6" style={{ transitionDelay: `${i * 40}ms` }}>
              <span className={`absolute bottom-6 left-0 top-6 w-1 ${BAR[w.tone]}`} />
              <div className="sm:col-span-5">
                {w.href ? (
                  <a href={w.href} {...ext(w.href)} className={`display text-3xl transition-colors sm:text-4xl ${HOVER[w.tone]}`}>
                    {w.name} {w.href.startsWith("http") ? "↗" : "↓"}
                  </a>
                ) : (
                  <span className="display text-3xl sm:text-4xl">{w.name}</span>
                )}
                <p className={`mono mt-2 ${TEXT[w.tone]}`}>{w.role}{w.year ? ` · ${w.year}` : ""}</p>
              </div>
              <p className="text-sm leading-relaxed text-bone-2 sm:col-span-7 sm:pt-2">{w.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* Xcadence: dark blue, in its own brand */}
      <XcadenceBlock />

      {/* Websites for other people: dark blue */}
      <section id="websites" className="band band-navy scroll-mt-12 overflow-hidden px-5 py-16 text-bone sm:px-8 lg:px-12 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="mono reveal !text-navy-hi">Design and build · 2026</p>
            <h2 className="display reveal mt-4 text-[17vw] leading-[0.82] sm:text-[12vw] lg:text-[8vw]">Websites</h2>
            <p className="reveal mt-6 max-w-md text-lg leading-snug">
              I design and build websites for other people as well as for my own projects. Design, build, hosting and the
              content pipeline, start to finish.
            </p>
            <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono reveal mt-8 inline-flex w-fit items-center gap-3 bg-bone px-6 py-4 !text-ink transition-opacity hover:opacity-85">
              Want a site? DM @theoelwell →
            </a>
            <p className="mono reveal mt-8 leading-relaxed">
              Also built:{" "}
              <a href={XC} target="_blank" rel="noreferrer" className="!text-bone/80 hover:!text-navy-hi">xcadencemusic.ai ↗</a>{" · "}
              this site
            </p>
          </div>
          <div className="grid content-start gap-8 sm:grid-cols-2 lg:col-span-7 lg:pt-10">
            {sites.map((s) => {
              const body = (
                <>
                  <SiteFrame bar={s.bar} name={s.name} shot={s.shot} />
                  <div className="mt-4 flex flex-col gap-1.5">
                    <h3 className="display text-2xl transition-colors group-hover:text-navy-hi sm:text-3xl">{s.name}{s.href ? " ↗" : ""}</h3>
                    <span className="mono !text-navy-hi">{s.kind}</span>
                  </div>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-bone/75">{s.text}</p>
                </>
              );
              const cls = "reveal group block";
              return s.href ? (
                <a key={s.name} href={s.href} target="_blank" rel="noreferrer" className={cls}>{body}</a>
              ) : (
                <div key={s.name} className={cls}>{body}</div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Methodmaths: drawn like methodmaths.info/start, in its purple, typeface, colours and button shape */}
      <section id="methodmaths" className="band band-mm scroll-mt-12 overflow-hidden px-5 py-16 font-mm text-white sm:px-8 lg:px-12 lg:py-24">
        <div className="mx-auto max-w-[1200px]">
          <div className="reveal flex flex-wrap items-center justify-between gap-4">
            <a href={MM} target="_blank" rel="noreferrer" className="inline-block rounded-[15px_0_15px_0] bg-white px-4 py-2.5 transition-opacity hover:opacity-90">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/methodmaths-logo.webp" alt="Methodmaths, interactive practice papers" width={900} height={197} className="h-10 w-auto sm:h-12" />
            </a>
            <p className="text-[15px] font-semibold text-mm-yellow">Chief Operations Officer · 2025 to now</p>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-16 gap-y-12">
            <div className="flex min-w-0 flex-[1_1_400px] flex-col gap-[22px]">
              <p className="reveal text-base font-semibold text-mm-yellow">{mm.label}</p>
              <h2 className="reveal text-[clamp(34px,4.4vw,54px)] font-bold leading-[1.15]">{mm.line}</h2>
              <p className="reveal max-w-[540px] text-[19px] leading-[1.75]">{mm.intro}</p>
              <p className="reveal max-w-[540px] border-l-2 border-mm-yellow pl-4 text-base leading-[1.7] text-white/85">
                My part: I run operations and the direct-to-consumer side, from finding customers and pricing to Meta ads, school
                and conference sales, and the AI features that point each student at the topics they most need.
              </p>
              <div className="reveal flex flex-wrap items-center gap-x-6 gap-y-3 pt-1.5">
                <a href={MM} target="_blank" rel="noreferrer" className="mm-btn bg-mm-orange">Start your free 7-day trial</a>
                <a href={mm.instagram} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-white transition-colors hover:text-mm-yellow">
                  <LiveCount id="mm" initial={stats} /> followers on Instagram ↗
                </a>
              </div>
              <div className="reveal mt-2 flex flex-wrap gap-3 border-t border-white/30 pt-[18px]">
                {mm.levels.map((l) => (
                  <span key={l} className="mm-pill">{l}</span>
                ))}
              </div>
            </div>
            <figure className="reveal m-0 flex min-w-0 flex-[1_1_440px] flex-col gap-3">
              <a href={MM} target="_blank" rel="noreferrer" aria-label="Methodmaths free trial">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/methodmaths-ipad.webp" alt="A Methodmaths GCSE question on an iPad, each step of the working marked" width={1200} height={875} loading="lazy" className="block h-auto w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.35)]" />
              </a>
              <figcaption className="text-center text-[15px] text-white/85">
                A real Methodmaths question, <span className="font-semibold text-mm-yellow">marked step by step.</span>
              </figcaption>
            </figure>
          </div>

          <div className="mt-16 lg:mt-20">
            <h3 className="reveal max-w-[720px] text-[clamp(24px,2.6vw,31px)] font-bold leading-[1.25]">{mm.claim}</h3>
            <div className="reveal mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {mm.features.map(([colour, title, body]) => (
                <div key={title} className="flex flex-col gap-2.5 rounded-[15px_0_15px_0] border border-white/25 bg-white/[0.09] p-6">
                  <span aria-hidden className="h-1.5 w-9 rounded-[3px_0_3px_0]" style={{ background: colour }} />
                  <h4 className="text-[19px] font-bold leading-[1.3]">{title}</h4>
                  <p className="text-base leading-[1.65] text-white/80">{body}</p>
                </div>
              ))}
            </div>
            <p className="reveal mt-6 text-base text-white/85">{mm.trust}</p>
          </div>

          <div className="mt-16 grid gap-8 lg:mt-20 lg:grid-cols-12">
            <div className="reveal lg:col-span-3">
              <p className="text-base font-semibold text-mm-yellow">Reels</p>
              <h3 className="mt-2 text-[clamp(26px,3vw,34px)] font-bold leading-[1.2]">On the feed</h3>
              <p className="mt-3 max-w-xs text-base leading-[1.65] text-white/85">Short videos from the Methodmaths channels.</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <a href={mm.instagram} target="_blank" rel="noreferrer" className="mm-pill">Instagram</a>
                <a href={mm.tiktok} target="_blank" rel="noreferrer" className="mm-pill">TikTok</a>
              </div>
            </div>
            <div className="reveal lg:col-span-9">
              <Reels reels={reels} frameClass="rounded-[15px_0_15px_0] border border-white/25" captionClass="mt-3 block text-[15px] font-semibold leading-snug text-white/90 transition-colors hover:text-mm-yellow" />
            </div>
          </div>
        </div>
      </section>

      {/* DJ and nights: dark green */}
      <section id="dj" className="band band-green scroll-mt-12 overflow-hidden px-5 py-16 text-bone sm:px-8 lg:px-12 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="mono reveal !text-green-hi">DJ · Promoter · Events</p>
            <h2 className="display reveal mt-4 text-[17vw] leading-[0.82] sm:text-[12vw] lg:text-[9vw]">
              DJ &amp; nights
            </h2>
            <ol className="reveal mt-10 max-w-xl">
              {[
                ["Tape London", "Last set at the album release of Irish rapper Travy (@travystop), with Static"],
                ["Club promotion", "Most of London's Mayfair clubs. In Nottingham: The Cell, and the events Shapes and Green Room Sessions"],
                ["Method Music", "Founder. House, rap and RnB events · @methodmusicsx"],
              ].map(([a, b]) => (
                <li key={a} className="flex flex-col gap-1 border-b border-bone/20 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                  <span className="display shrink-0 text-2xl sm:text-3xl">{a}</span>
                  <span className="mono leading-relaxed !text-bone/80 sm:max-w-[56%] sm:text-right">{b}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="reveal flex flex-col justify-end gap-6 lg:col-span-5">
            {club?.videoSrc && <video src={club.videoSrc} poster={club.src} muted loop playsInline autoPlay preload="metadata" className="aspect-[4/3] w-full rounded-lg border border-bone/15 object-cover" />}
            <p className="text-lg leading-snug">
              House, rap and RnB. Based across Essex, Notts / Loughborough and London.
            </p>
            <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono inline-flex w-fit items-center gap-3 bg-bone px-6 py-4 !text-ink transition-opacity hover:opacity-85">
              DM for sets, guest list and tables →
            </a>
          </div>
        </div>
      </section>

      {/* Music: red, the album */}
      <section id="music" className="band band-red scroll-mt-12 overflow-hidden px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="reveal flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="mono !text-bone/80">Debut album · THEOELWELL</p>
            <h2 className="mt-2 font-fraktur text-[19vw] font-bold leading-[0.95] text-bone sm:text-8xl lg:text-9xl">The St(art)</h2>
          </div>
          <div className="pb-3 text-right">
            <p className="display text-4xl text-red-hi sm:text-5xl">03/03/27</p>
            <p className="mono mt-2 !text-bone/80">Leigh-on-Sea · Essex</p>
          </div>
        </div>
        <div className="dusk-band reveal mb-8 mt-6 h-1.5 w-full" />
        <div className="reveal">
          <Artwork items={artwork} />
          <p className="mono mt-4">Artwork · open any cover for the full 4K file</p>
        </div>
        {(profile.soundcloud || profile.spotify) && (
          <div className="reveal mt-10 flex flex-wrap items-center gap-3">
            <span className="mono mr-2">Listen</span>
            {profile.soundcloud && (
              <a href={profile.soundcloud} target="_blank" rel="noreferrer" className="mono inline-flex items-center gap-2 border border-bone/30 px-4 py-3 !text-bone transition-colors hover:border-red-hi hover:!text-red-hi">SoundCloud ↗</a>
            )}
            {profile.spotify && (
              <a href={profile.spotify} target="_blank" rel="noreferrer" className="mono inline-flex items-center gap-2 border border-bone/30 px-4 py-3 !text-bone transition-colors hover:border-red-hi hover:!text-red-hi">Spotify ↗</a>
            )}
          </div>
        )}
        {beatList.length > 0 && (
          <div id="beats" className="scroll-mt-20 pt-16 lg:pt-24">
            <div className="reveal mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="mono !text-red-hi">Produced as prodtagyourit</p>
                <h3 className="display mt-3 text-6xl sm:text-7xl lg:text-8xl">Beats for sale</h3>
              </div>
              <a href="https://www.instagram.com/prodtagyourit/" target="_blank" rel="noreferrer" className="mono transition-colors hover:text-red-hi">@prodtagyourit ↗</a>
            </div>
            <Beats beats={beatList as Beat[]} />
          </div>
        )}
        {beats.length > 0 && (
          <div className="reveal mt-14">
            <div className="mb-4 flex items-end justify-between">
              <p className="mono">Beats · on Instagram</p>
              <a href="https://www.instagram.com/prodtagyourit/" target="_blank" rel="noreferrer" className="mono hover:text-red-hi transition-colors">@prodtagyourit →</a>
            </div>
            <MediaGrid items={beats} filters={false} />
          </div>
        )}
      </section>

      {/* Modelling: black and white */}
      <section id="modelling" className="band band-ink scroll-mt-12 overflow-hidden px-5 py-16 text-bone sm:px-8 lg:px-12 lg:py-24">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="mono reveal !text-bone/80">Model · Digitals</p>
            <h2 className="display reveal mt-4 text-[17vw] leading-[0.82] sm:text-[12vw] lg:text-[8vw]">Modelling</h2>
          </div>
          <div className="lg:col-span-5 lg:pb-2">
            <p className="reveal max-w-md text-lg leading-snug">
              Digitals and recent shots. Based across Essex, Notts / Loughborough and London.
            </p>
            <div className="reveal mt-6 flex flex-wrap gap-3">
              <a href={profile.instagram} target="_blank" rel="noreferrer" className="mono inline-flex w-fit items-center gap-3 bg-bone px-6 py-4 !text-ink transition-opacity hover:opacity-85">
                DM for bookings →
              </a>
              <a href="/gallery" className="mono inline-flex w-fit items-center gap-3 border border-bone/30 px-6 py-4 !text-bone transition-colors hover:border-bone">
                All photos →
              </a>
            </div>
          </div>
        </div>
        <div className="mt-10 lg:mt-14">
          <Digitals own={digitals} lead={lead} match={modelling.match} codes={modelling.posts as string[]} instagram={profile.instagram} initial={feed} />
        </div>
      </section>

      {/* Latest and selected */}
      <section id="photos" className="scroll-mt-12 border-t hairline px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="mb-8 flex items-end justify-between">
          <div className="flex items-baseline gap-4">
            <span className="mono reveal">03</span>
            <h2 className="display reveal text-4xl sm:text-5xl lg:text-6xl">Latest</h2>
          </div>
          <a href="/gallery" className="mono reveal hover:text-acid transition-colors">Full gallery →</a>
        </div>
        <p className="mono reveal mb-5 flex items-center gap-2">
          <span className="pulse inline-block h-1.5 w-1.5 rounded-full bg-green-hi" />
          Newest first, straight from the feeds · swipe across
        </p>
        <LatestStrip base={own} initial={feed} />
        {feat.length > 0 && (
          <>
            <p className="mono reveal mb-5 mt-14">Selected</p>
            <FeaturedStrip items={feat} />
          </>
        )}
      </section>

      {/* Follow */}
      <Section n="04" title="Follow" id="follow">
        <Socials initial={stats} />
      </Section>
    </>
  );
}
