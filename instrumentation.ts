/* Runs once when the server starts: start the loop that follows TikTok and Instagram (new posts, deleted posts,
   follower and view figures) and log the figures the site opens with. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getLiveStats } = await import("./lib/live");
  const { startSync } = await import("./lib/feed");
  startSync(); // first pass a few seconds after start, then every five minutes
  void getLiveStats()
    .then((s) => console.log("[live] start", JSON.stringify({ totals: s.totals, values: s.values })))
    .catch((e) => console.log("[live] start failed", String(e)));
}
