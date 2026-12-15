#!/usr/bin/env bash
# Runs on a GitHub runner. scripts/assets.mode picks the job:
#   assets  fetch public brand images, site screenshots and Methodmaths short videos
#   verify  screenshot the live site section by section and read its live figures
#   bykaizen  screenshot the BYKAIZEN home page and print its security headers
#   headers   print each live site's https status and security headers
#   probe     read the live feed and figures, and what TikTok and Instagram answer for existing and missing posts
set -u
MODE="$(head -n1 scripts/assets.mode | awk '{print $1}')"
mkdir -p out
echo "mode: $MODE" | tee out/mode.txt
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

if [ "$MODE" = "verify" ]; then
  mkdir -p /tmp/pp && cp scripts/verify_live.mjs /tmp/pp/ && (cd /tmp/pp && npm i --silent --no-audit --no-fund puppeteer-core >/dev/null 2>&1)
  (cd /tmp/pp && node verify_live.mjs) 2>&1 | tee out/verify.log
  cp -r /tmp/pp/out/verify out/ 2>/dev/null
  exit 0
fi

if [ "$MODE" = "probe" ]; then
  # What the live site holds, and what TikTok and Instagram give a server for posts that exist and posts that do not.
  mkdir -p out/probe
  SITE="https://theoelwell-web-production.up.railway.app"
  curl -s --max-time 30 "$SITE/api/feed" -o out/probe/feed.json; echo "feed bytes=$(stat -c%s out/probe/feed.json)"
  curl -s --max-time 30 "$SITE/api/stats" -o out/probe/stats.json; echo "stats: $(head -c 600 out/probe/stats.json)"
  code=$(curl -sL --max-time 30 -A "$UA" -H "accept-language: en-GB,en;q=0.9" -o out/probe/tiktok_theoelwell.html -w '%{http_code}' "https://www.tiktok.com/embed/@theoelwell"); echo "tiktok profile embed http=$code bytes=$(stat -c%s out/probe/tiktok_theoelwell.html)"
  FIRST=$(grep -o '"id":"[0-9]\{15,22\}"' out/probe/tiktok_theoelwell.html | head -1 | grep -o '[0-9]\{15,22\}')
  for id in "$FIRST" 7715977463209250070 7715975973098802454 7000000000000000001; do
    for kind in video photo; do
      code=$(curl -s --max-time 20 -A "$UA" -o "out/probe/oembed_${kind}_$id.json" -w '%{http_code}' "https://www.tiktok.com/oembed?url=https://www.tiktok.com/@theoelwell/$kind/$id")
      echo "tiktok oembed $kind $id http=$code body=$(head -c 260 "out/probe/oembed_${kind}_$id.json" | tr '\n' ' ')"
    done
    code=$(curl -sL --max-time 20 -A "$UA" -o "out/probe/ttv2_$id.html" -w '%{http_code}' "https://www.tiktok.com/embed/v2/$id"); echo "tiktok embed v2 $id http=$code bytes=$(stat -c%s "out/probe/ttv2_$id.html")"
  done
  for c in DgA_sRoIRsX DgXfFHmoGhG AAAAAAAAAAA; do
    code=$(curl -sL --max-time 30 -A "$UA" -H "accept-language: en-GB,en;q=0.9" -o "out/probe/igpost_$c.html" -w '%{http_code}' "https://www.instagram.com/p/$c/embed/captioned/")
    f="out/probe/igpost_$c.html"
    echo "ig post embed $c http=$code bytes=$(stat -c%s "$f") video_url=$(grep -c 'video_url' "$f") display_url=$(grep -c 'display_url' "$f") EmbeddedMedia=$(grep -c 'EmbeddedMedia' "$f") unavailable=$(grep -c -i 'may be broken\|unavailable\|removed' "$f") caption=$(grep -c 'Caption' "$f")"
  done
  exit 0
fi

if [ "$MODE" = "mmprobe" ]; then
  # The Methodmaths start page as served, so its fonts and colours can be matched exactly.
  mkdir -p out/probe out/sites
  curl -sL --max-time 40 -A "$UA" "https://www.methodmaths.info/start" -o out/probe/mm_start.html
  echo "start page bytes=$(stat -c%s out/probe/mm_start.html)"
  grep -o -i 'font-family:[^;}"]*' out/probe/mm_start.html | sort | uniq -c | sort -rn | head -30
  grep -o -i 'https://[^"'"'"' )]*\(typekit\|fonts.googleapis\|use.fontawesome\|fonts.gstatic\)[^"'"'"' )]*' out/probe/mm_start.html | sort -u | head -20
  CHROME="$(command -v google-chrome || true)"
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1440,1800 --virtual-time-budget=15000 --screenshot=out/sites/methodmaths-start-tall.png "https://www.methodmaths.info/start" >/dev/null 2>&1
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=390,1700 --virtual-time-budget=15000 --screenshot=out/sites/methodmaths-start-phone.png "https://www.methodmaths.info/start" >/dev/null 2>&1
  ls -la out/sites
  exit 0
fi

if [ "$MODE" = "igprobe" ]; then
  # What Instagram's public profile embed returns to a server address, to see which figures it still carries.
  mkdir -p out/probe
  for h in methodmaths theoelwell prodtagyourit; do
    code=$(curl -sL --max-time 30 -A "$UA" -H "accept-language: en-GB,en;q=0.9" -o "out/probe/ig_$h.html" -w '%{http_code} %{url_effective}' "https://www.instagram.com/$h/embed/")
    echo "ig $h $code bytes=$(stat -c%s "out/probe/ig_$h.html" 2>/dev/null)"
    grep -o -i '.\{70\}follower.\{90\}' "out/probe/ig_$h.html" | head -4
  done
  exit 0
fi

if [ "$MODE" = "bykaizen" ]; then
  # The BYKAIZEN home page as visitors see it, for its card in the Websites section.
  mkdir -p out/sites
  CHROME="$(command -v google-chrome || command -v chromium-browser || command -v chromium || true)"
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1440,900 --virtual-time-budget=12000 --screenshot=out/sites/bykaizen.png "https://bykaizen.up.railway.app" >/dev/null 2>&1
  [ -s out/sites/bykaizen.png ] && echo "shot bykaizen $(stat -c%s out/sites/bykaizen.png) bytes" || echo "FAILED shot bykaizen"
  curl -sI --max-time 20 "https://bykaizen.up.railway.app" | tr -d '\r' | grep -i -E '^(HTTP|strict-transport|content-security|x-frame|x-content-type|referrer|permissions|cross-origin)' | tee out/bykaizen_headers.txt
  exit 0
fi

if [ "$MODE" = "headers" ]; then
  # What each live site answers with: https status, whether plain http is sent on to https, and its security headers.
  for h in bykaizen.up.railway.app theoelwell-web-production.up.railway.app henryhamilton-web-production.up.railway.app \
           www.xcadencemusic.ai xcadencemusic.ai www.ascendmarkets.co.uk www.lqdf.co.uk web-production-497f8.up.railway.app; do
    {
      echo "== $h"
      echo "http:  $(curl -s -o /dev/null --max-time 20 -w '%{http_code} -> %{redirect_url}' "http://$h/")"
      echo "https: $(curl -s -o /dev/null --max-time 20 -w '%{http_code} tls=%{ssl_verify_result}' "https://$h/")"
      curl -sI --max-time 20 -A "$UA" "https://$h/" | tr -d '\r' | grep -i -E '^(strict-transport|content-security|x-frame|x-content-type|referrer|permissions|cross-origin|x-powered-by|server|set-cookie)' | cut -c1-400
    } 2>&1 | tee -a out/headers.txt
  done
  exit 0
fi

if [ "$MODE" = "assets" ]; then
  mkdir -p out/brand out/sites out/reels
  SQ="https://images.squarespace-cdn.com/content/v1/5efaf8e1d4e1c66f26efd8d2"
  dl() { curl -fsSL --max-time 60 -A "$UA" "$1" -o "$2" && echo "saved $2 $(stat -c%s "$2") bytes" || echo "FAILED $1"; }
  dl "$SQ/84bfb212-f848-4c5f-ab22-1bf8c8fd519f/mm_full_logo_grey_2024.jpg?format=1500w" out/brand/methodmaths-logo.jpg
  dl "$SQ/11e9981b-8e1b-4624-806d-6c0d1f82e212/iPad_GCSE_Problem_Solving.png?format=1500w" out/brand/methodmaths-ipad-gcse.png
  CHROME="$(command -v google-chrome || command -v chromium-browser || command -v chromium || true)"
  shot() {
    "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
      --window-size="$3" --virtual-time-budget=12000 --screenshot="out/sites/$2.png" "$1" >/dev/null 2>&1
    [ -s "out/sites/$2.png" ] && echo "shot $2 $(stat -c%s "out/sites/$2.png") bytes" || echo "FAILED shot $1"
  }
  shot "https://henryhamilton-web-production.up.railway.app" henry 1440,900
  shot "https://www.ascendmarkets.co.uk" ascend 1440,900
  shot "https://xcadencemusic.ai" xcadence 1440,900
  node scripts/fetch_reels.mjs methodmathsai mm || echo "FAILED reels methodmathsai"
  ls -la out/brand out/sites out/reels
fi
