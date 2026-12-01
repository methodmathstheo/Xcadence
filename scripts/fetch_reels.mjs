// Saves the short videos listed on a public TikTok profile embed (cover + mp4) into out/reels/.
// Usage: node scripts/fetch_reels.mjs <handle> <prefix>
import fs from "node:fs";

const [handle, prefix] = process.argv.slice(2);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
fs.mkdirSync("out/reels", { recursive: true });

const res = await fetch(`https://www.tiktok.com/embed/@${handle}`, { headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9" } });
const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
const html = await res.text();
const m = html.match(/<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/);
if (!m) throw new Error(`no data in the page (HTTP ${res.status})`);
const data = JSON.parse(m[1]).source.data[`/embed/@${handle}`];
const list = data.videoList ?? [];
console.log(`@${handle}: ${list.length} videos, followers ${data.userInfo?.followerCount}`);

const save = async (url, file) => {
  const r = await fetch(url, { headers: { "user-agent": UA, referer: "https://www.tiktok.com/", cookie } });
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok || buf.length < 5000) throw new Error(`HTTP ${r.status}, ${buf.length} bytes`);
  fs.writeFileSync(file, buf);
  return `${buf.length} bytes ${r.headers.get("content-type")}`;
};

const out = [];
for (const v of list) {
  const base = `out/reels/${prefix}_${v.id}`;
  const row = { id: v.id, desc: v.desc, plays: v.playCount, width: v.width, height: v.height, video: false, cover: false };
  try { console.log(`${v.id} cover`, await save(v.originCoverUrl || v.coverUrl, `${base}.img`)); row.cover = true; } catch (e) { console.log(`${v.id} cover FAILED ${e.message}`); }
  try { console.log(`${v.id} video`, await save(v.playAddr, `${base}.mp4`)); row.video = true; } catch (e) { console.log(`${v.id} video FAILED ${e.message}`); }
  out.push(row);
}
fs.writeFileSync(`out/reels/${prefix}.json`, JSON.stringify({ handle, followers: data.userInfo?.followerCount ?? null, videos: out }, null, 1));
