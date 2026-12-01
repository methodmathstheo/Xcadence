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
for (const u of ["https://www.lqdf.co.uk", "https://web-production-e893ec.up.railway.app"]) {
  try {
    const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
    console.log("GET", u, r.status, JSON.stringify((await r.text()).replace(/\s+/g, " ").slice(0, 200)));
  } catch (e) {
    console.log("GET FAILED", u, String(e));
  }
}
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const targets = [["section", 0], ["#xcadence", 420], ["#websites", -60], ["#methodmaths", -60], ["#methodmaths", 620], ["#dj", -80], ["#music", -100], ["#follow", -60]];
for (const [tag, w, h] of [["d", 1440, 900], ["m", 390, 844]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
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
  await page.close();
}
await browser.close();
