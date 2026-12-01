#!/usr/bin/env bash
# Fetches public brand images and takes screenshots of live sites, for use on the portfolio.
set -u
mkdir -p out/brand out/sites out/probe
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
SQ="https://images.squarespace-cdn.com/content/v1/5efaf8e1d4e1c66f26efd8d2"

dl() { curl -fsSL --max-time 60 -A "$UA" "$1" -o "$2" && echo "saved $2 $(stat -c%s "$2") bytes" || echo "FAILED $1"; }
dl "$SQ/84bfb212-f848-4c5f-ab22-1bf8c8fd519f/mm_full_logo_grey_2024.jpg?format=1500w" out/brand/methodmaths-logo.jpg
dl "$SQ/11e9981b-8e1b-4624-806d-6c0d1f82e212/iPad_GCSE_Problem_Solving.png?format=1500w" out/brand/methodmaths-ipad-gcse.png
dl "$SQ/4cf4eef8-8490-4ca3-8fca-d5a9f7bdae1b/iPad_Homepage_Exam_Questions_By_Topic.png?format=1500w" out/brand/methodmaths-ipad-topics.png
dl "$SQ/14f8506a-0a0e-43a3-a65f-3626ef5781e5/iPad_Homepage_Simple_Motivational.png?format=1500w" out/brand/methodmaths-ipad-home.png

CHROME="$(command -v google-chrome || command -v chromium-browser || command -v chromium || true)"
echo "chrome: $CHROME"
shot() {
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$3" --virtual-time-budget=12000 --screenshot="out/sites/$2.png" "$1" >/dev/null 2>&1
  [ -s "out/sites/$2.png" ] && echo "shot $2 $(stat -c%s "out/sites/$2.png") bytes" || echo "FAILED shot $1"
}
shot "https://henryhamilton-web-production.up.railway.app" henry 1440,900
shot "https://www.lqdf.co.uk" lqdf 1440,900
shot "https://www.ascendmarkets.co.uk" ascend 1440,900
shot "https://xcadencemusic.ai" xcadence 1440,900
shot "https://www.methodmaths.info/start" methodmaths-start 1440,900
shot "https://theoelwell-web-production.up.railway.app" theo 1440,900
shot "https://theoelwell-web-production.up.railway.app" theo-phone 390,844

for h in theoelwell methodmathsai; do
  code=$(curl -sL --max-time 30 -A "$UA" -H "accept-language: en-GB,en;q=0.9" -o "out/probe/tiktok_$h.html" -w '%{http_code}' "https://www.tiktok.com/embed/@$h")
  echo "tiktok @$h http=$code bytes=$(stat -c%s "out/probe/tiktok_$h.html" 2>/dev/null)"
  grep -o '"followerCount":[0-9]*' "out/probe/tiktok_$h.html" | head -3
  echo "playCount entries: $(grep -o '"playCount":[0-9]*' "out/probe/tiktok_$h.html" | wc -l)"
done
ls -la out/brand out/sites out/probe
