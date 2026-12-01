/* Runs once when the server starts: read the live figures so the first visitor does not wait for them,
   log which sources answered, and start the loop that picks up new posts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getLiveStats } = await import("./lib/live");
  const { startSync } = await import("./lib/feed");
  startSync(); // new TikTok and Instagram posts, every ten minutes
  void getLiveStats()
    .then((s) => console.log("[live] start", JSON.stringify({ totals: s.totals, values: s.values })))
    .catch((e) => console.log("[live] start failed", String(e)));
}
