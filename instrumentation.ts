/* Runs once when the server starts: read the live figures so the first visitor does not wait for them,
   and log which sources answered. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getLiveStats } = await import("./lib/live");
  void getLiveStats()
    .then((s) => console.log("[live] start", JSON.stringify({ totals: s.totals, values: s.values })))
    .catch((e) => console.log("[live] start failed", String(e)));
}
