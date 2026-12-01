#!/usr/bin/env bash
# Fetches public brand images and takes screenshots of live sites, for use on the portfolio.
set -u
mkdir -p out/brand out/sites out/probe out/reels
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
shot "https://henryhamilton-web-production.up.railway.app/venues" henry-venues 1440,900
shot "https://www.ascendmarkets.co.uk" ascend 1440,900
shot "https://xcadencemusic.ai" xcadence 1440,900

# LQDF came back blank on the first pass: give it longer and try both addresses.
curl -sIL --max-time 30 -A "$UA" "https://www.lqdf.co.uk" | grep -iE "^HTTP|^location" | head -8
"$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1440,900 \
  --virtual-time-budget=40000 --run-all-compositor-stages-before-draw --user-agent="$UA" --screenshot="out/sites/lqdf.png" "https://www.lqdf.co.uk" >/dev/null 2>&1
echo "shot lqdf $(stat -c%s out/sites/lqdf.png 2>/dev/null) bytes"
"$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1440,900 \
  --virtual-time-budget=40000 --run-all-compositor-stages-before-draw --user-agent="$UA" --screenshot="out/sites/lqdf-railway.png" "https://web-production-e893ec.up.railway.app" >/dev/null 2>&1
echo "shot lqdf-railway $(stat -c%s out/sites/lqdf-railway.png 2>/dev/null) bytes"

node scripts/fetch_reels.mjs methodmathsai mm || echo "FAILED reels methodmathsai"
ls -la out/brand out/sites out/reels
