// The live site as a visitor gets it: figures, followed posts, headers, and screenshots section by section. Run on a GitHub runner.
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const SITE = "https://theoelwell-web-production.up.railway.app";
fs.mkdirSync("out/verify", { recursive: true });
// A push restarts the site. If WAIT_FOR is set, wait until the page carries that text (the new version is up), then let it settle.
if (process.env.WAIT_FOR) {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    up = await fetch(SITE + "/", { cache: "no-store" }).then((r) => r.text()).then((t) => t.includes(process.env.WAIT_FOR)).catch(() => false);
    if (!up) await new Promise((r) => setTimeout(r, 6000));
  }
  console.log("new version answering:", up);
  await new Promise((r) => setTimeout(r, 12000));
}
const head = async (path) => (await fetch(SITE + path, { headers: { range: "bytes=0-99" } })).status;
try {
  const r = await fetch(SITE + "/api/stats");
  console.log("stats", r.status, (await r.text()).slice(0, 900));
} catch (e) {
  console.log("stats FAILED", String(e));
}
// What the site is following, and whether each file is served.
try {
  const r = await fetch(SITE + "/api/feed");
  const j = await r.json();
  console.log("feed", r.status, "checkedAt", j.checkedAt, "frames", j.items.length, "rev", j.rev, "views in feed", j.items.filter((i, n, a) => a.findIndex((x) => x.postUrl === i.postUrl) === n).reduce((n, i) => n + (i.plays || 0), 0));
  for (const it of j.items) {
    console.log("feed item", it.date, it.location, it.video ? "video" : "photo", "plays", it.plays, JSON.stringify(it.caption.slice(0, 36)), "file", await head(it.file), "poster", it.poster ? await head(it.poster) : "-", it.postUrl.split("/").pop());
  }
} catch (e) {
  console.log("feed FAILED", String(e));
}
// A video that has been deleted on TikTok must not be served any more.
for (const f of process.env.GONE ? process.env.GONE.split(",") : []) console.log("deleted file", f, "->", await head("/media/instagram/" + f));

try {
  const r = await fetch(SITE + "/");
  for (const h of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy", "x-powered-by", "cache-control"]) console.log("header", h, "=", (r.headers.get(h) || "(none)").slice(0, 90));
  const html = await r.text();
  console.log("html: modelling", html.includes('id="modelling"'), "| model in title", /<title>[^<]*Model/.test(html), "| followed post in html", /tt_\d+/.test(html), "| method music link", (html.match(/instagram\.com\/methodmusic\w+/) || [])[0]);
} catch (e) {
  console.log("headers FAILED", String(e));
}
for (const [u, init] of [
  [SITE + "/api/ingest?name=probe.jpg", { method: "POST", body: "x".repeat(2000) }],
  [SITE + "/api/ingest", { method: "GET" }],
  [SITE + "/api/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ figures: { mm: 1 } }) }],
]) {
  try {
    console.log("locked?", init.method, u.replace(SITE, ""), "->", (await fetch(u, init)).status);
  } catch (e) {
    console.log("locked? FAILED", u, String(e));
  }
}

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const targets = [["section", 0], ["#work", -20], ["#modelling", -60], ["#photos", -60], ["#follow", -60]];
for (const [tag, w, h] of [["d", 1440, 900], ["m", 390, 844]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  const blocked = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to|Hydration|did not match/i.test(m.text())) blocked.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => blocked.push("PAGEERROR " + String(e).slice(0, 160)));
  // A push restarts the site; if this lands in the few seconds it is down, wait and load it again.
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.goto(SITE, { waitUntil: "networkidle2", timeout: 60000 }).catch(() => {});
    if (await page.evaluate(() => !!document.querySelector("#follow")).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 8000));
  }
  await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 500) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await new Promise((r) => setTimeout(r, 80));
  }
  let i = 0;
  for (const [sel, off] of targets) {
    await page.evaluate(([s, o]) => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + o); }, [sel, off]);
    await new Promise((r) => setTimeout(r, 2200));
    await page.screenshot({ path: `out/verify/${tag}_${String(i++).padStart(2, "0")}.jpg`, type: "jpeg", quality: 74 });
  }
  const info = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    nav: [...document.querySelectorAll("header nav li")].filter((li) => li.offsetParent !== null).map((li) => li.textContent.trim()).join(" · "),
    videos: [...document.querySelectorAll("video")].map((v) => v.currentSrc.split("/").pop() + ":" + v.readyState + (v.paused ? ":paused" : ":playing")),
    broken: [...document.images].filter((im) => im.complete && im.naturalWidth === 0).map((im) => im.src.split("/").pop()),
    modelling: document.querySelector("#modelling")?.innerText.replace(/\s+/g, " ").slice(0, 300),
    digitals: [...document.querySelectorAll("#modelling img")].map((im) => im.src.split("/").pop() + ":" + im.naturalWidth),
    follow: document.querySelector("#follow")?.innerText.replace(/\s+/g, " ").slice(0, 700),
  }));
  console.log(tag, JSON.stringify(info));
  console.log(tag, "page problems:", JSON.stringify(blocked));
  await page.close();
}
for (const [tag, w, h, mobile] of [["gallery_d", 1440, 900, false], ["gallery_m", 390, 844, true]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.goto(SITE + "/gallery", { waitUntil: "networkidle2", timeout: 60000 }).catch(() => {});
    if (await page.evaluate(() => !!document.querySelector("h1")).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 8000));
  }
  await new Promise((r) => setTimeout(r, 2500));
  const info = await page.evaluate(() => ({ head: document.querySelector("h1")?.nextElementSibling?.textContent, tiles: document.querySelectorAll("button[aria-label]").length, broken: [...document.images].filter((im) => im.complete && im.naturalWidth === 0).length, overflow: document.documentElement.scrollWidth - window.innerWidth }));
  console.log(tag, JSON.stringify(info));
  await page.screenshot({ path: `out/verify/${tag}.jpg`, type: "jpeg", quality: 74 });
  await page.close();
}
await browser.close();
