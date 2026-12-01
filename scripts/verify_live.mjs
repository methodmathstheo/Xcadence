// Screenshots of the live site at each section, plus the live figures endpoint. Run on a GitHub runner.
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const SITE = "https://theoelwell-web-production.up.railway.app";
fs.mkdirSync("out/verify", { recursive: true });
try {
  const r = await fetch(SITE + "/api/stats");
  console.log("stats", r.status, (await r.text()).slice(0, 900));
} catch (e) {
  console.log("stats FAILED", String(e));
}
// Posts picked up automatically: what the feed holds and whether its files are served.
try {
  const r = await fetch(SITE + "/api/feed");
  const j = await r.json();
  console.log("feed", r.status, "checkedAt", j.checkedAt, "items", j.items.length);
  for (const it of j.items.slice(0, 8)) {
    const head = await fetch(SITE + it.file, { method: "GET", headers: { range: "bytes=0-99" } });
    const poster = it.poster ? (await fetch(SITE + it.poster, { headers: { range: "bytes=0-99" } })).status : "-";
    console.log("feed item", it.date, it.location, JSON.stringify(it.caption.slice(0, 40)), "file", head.status, head.headers.get("content-type"), "poster", poster);
  }
} catch (e) {
  console.log("feed FAILED", String(e));
}

// Security: headers on the site, and the upload endpoints must refuse.
try {
  const r = await fetch(SITE + "/");
  for (const h of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy", "x-powered-by"]) console.log("header", h, "=", (r.headers.get(h) || "(none)").slice(0, 90));
} catch (e) {
  console.log("headers FAILED", String(e));
}
for (const [u, init] of [
  [SITE + "/api/ingest?name=probe.jpg", { method: "POST", body: "x".repeat(2000) }],
  [SITE + "/api/ingest", { method: "GET" }],
  [SITE + "/api/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ figures: { mm: 1 } }) }],
  ["https://henryhamilton-web-production.up.railway.app/api/ingest?name=probe.jpg", { method: "POST", body: "x".repeat(2000) }],
  ["https://henryhamilton-web-production.up.railway.app/api/ingest", { method: "GET" }],
]) {
  try {
    const r = await fetch(u, init);
    console.log("locked?", init.method, u.replace("https://", "").slice(0, 60), "->", r.status);
  } catch (e) {
    console.log("locked? FAILED", u, String(e));
  }
}
for (const u of ["https://www.lqdf.co.uk", "https://web-production-e893ec.up.railway.app"]) {
  try {
    const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
    console.log("GET", u, r.status, JSON.stringify((await r.text()).replace(/\s+/g, " ").slice(0, 200)));
  } catch (e) {
    console.log("GET FAILED", u, String(e));
  }
}
// The other live sites: which protective headers each one sends.
for (const u of ["https://henryhamilton-web-production.up.railway.app/", "https://xcadencemusic.ai/", "https://www.ascendmarkets.co.uk/"]) {
  try {
    const r = await fetch(u, { redirect: "follow" });
    const has = (h) => (r.headers.get(h) ? "yes" : "NO");
    console.log("site", u, r.status, "| csp", has("content-security-policy"), "| hsts", has("strict-transport-security"), "| frame", has("x-frame-options"), "| nosniff", has("x-content-type-options"), "| powered-by", r.headers.get("x-powered-by") || "hidden");
  } catch (e) {
    console.log("site FAILED", u, String(e));
  }
}
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const targets = [["section", 0], ["#dj", -80], ["#photos", -60], ["#follow", -60]];
for (const [tag, w, h] of [["d", 1440, 900], ["m", 390, 844]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  const blocked = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 160)); });
  await page.goto(SITE, { waitUntil: "networkidle2", timeout: 60000 });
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
    videos: [...document.querySelectorAll("video")].map((v) => v.currentSrc.split("/").pop() + ":" + v.readyState + (v.paused ? ":paused" : ":playing")),
    broken: [...document.images].filter((im) => im.complete && im.naturalWidth === 0).map((im) => im.src.split("/").pop()),
    follow: document.querySelector("#follow")?.innerText.replace(/\s+/g, " ").slice(0, 600),
  }));
  console.log(tag, JSON.stringify(info));
  console.log(tag, "policy violations:", JSON.stringify(blocked));
  await page.close();
}
// The gallery page with the feed merged in, on desktop and phone.
for (const [tag, w, h, mobile] of [["gallery_d", 1440, 900, false], ["gallery_m", 390, 844, true]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await page.goto(SITE + "/gallery", { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  const info = await page.evaluate(() => ({ head: document.querySelector("h1")?.nextElementSibling?.textContent, tiles: document.querySelectorAll("button[aria-label]").length, broken: [...document.images].filter((im) => im.complete && im.naturalWidth === 0).length, nav: [...document.querySelectorAll("header nav li")].filter((li) => li.offsetParent !== null).map((li) => li.textContent.trim()).join(" · ") }));
  console.log(tag, JSON.stringify(info));
  await page.screenshot({ path: `out/verify/${tag}.jpg`, type: "jpeg", quality: 74 });
  await page.close();
}

// Henry's site under its new policy: nothing blocked, SoundCloud player still framed.
{
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const blocked = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 160)); });
  await page.goto("https://henryhamilton-web-production.up.railway.app/", { waitUntil: "networkidle2", timeout: 60000 });
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 500) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await new Promise((r) => setTimeout(r, 80));
  }
  await new Promise((r) => setTimeout(r, 2500));
  const info = await page.evaluate(() => ({
    frames: [...document.querySelectorAll("iframe")].map((f) => f.src.slice(0, 34)),
    broken: [...document.images].filter((im) => im.complete && im.naturalWidth === 0).length,
    videos: [...document.querySelectorAll("video")].filter((v) => v.readyState >= 2).length + "/" + document.querySelectorAll("video").length,
  }));
  const sc = page.frames().filter((f) => f.url().includes("soundcloud.com")).length;
  console.log("henry", JSON.stringify(info), "soundcloud frames loaded:", sc, "policy violations:", JSON.stringify(blocked));
  await page.evaluate(() => document.querySelector("iframe")?.scrollIntoView({ block: "center" }));
  await new Promise((r) => setTimeout(r, 1500));
  await page.screenshot({ path: "out/verify/henry_listen.jpg", type: "jpeg", quality: 74 });
  await page.close();
}
await browser.close();
