#!/bin/bash
# Reface toate capturile pentru Google Play (ro + en, 8 fiecare) și imaginea mare, din aplicația reală.
#   scripts/store-v4/capturi.sh [S]          capturi + imaginea mare
#   CLIP=1 scripts/store-v4/capturi.sh [S]   și clipul TikTok „Albumul lunii”
#   NOU=1 …                                  importă din nou pozele (~7 min; altfel folosește biblioteca deja analizată)
# S = folderul de lucru, cu famt/ (pozele generate de AI) și crebuild2/models. Rezultatul: S/creste/{capturi,clip}.
# Codul fotografiat e cel din arborele în care stă scriptul. Portul 5256 e obligatoriu: biblioteca e legată de el.
set -euo pipefail
APP=$(cd "$(dirname "$0")/../.." && pwd); S=$(cd "${1:-/tmp/claude-0/s/813044446767/scratchpad}" && pwd); W=$S/creste/lucru
mkdir -p "$W/clip" "$W/thumbs" "$S/creste/capturi" "$S/creste/clip" "$APP/public/models"
[ -f "$APP/public/models/blazeface.json" ] || cp "$S"/crebuild2/models/* "$APP/public/models/"
for f in "$APP"/scripts/store-v4/*.{js,py,html}; do sed -e "s#@APP@#$APP#g; s#@S@#$S#g" "$f" > "$W/$(basename "$f")"; done
printf "import base from '%s/vite.config.ts';\nexport default { ...base, root: '%s', cacheDir: '%s/vc', server: { fs: { strict: false }, hmr: false, port: 5256, strictPort: true, watch: null } };\n" "$APP" "$APP" "$W" > "$W/vite.config.mjs"
(echo > /dev/tcp/localhost/5256) 2>/dev/null && { echo "Portul 5256 e ocupat: oprește serverul vechi și încearcă din nou."; exit 1; }
(cd "$APP" && exec node node_modules/vite/bin/vite.js --config "$W/vite.config.mjs") > "$W/vite.log" 2>&1 & V=$!
trap 'kill $V 2>/dev/null || true' EXIT
for _ in $(seq 60); do (echo > /dev/tcp/localhost/5256) 2>/dev/null && break; sleep 1; done
cd "$W"; export NODE_PATH="${NODE_PATH:-}:$S/node_modules:$APP/node_modules:$(npm root -g)"
if [ -n "${NOU:-}" ] || [ ! -d prof ]; then
  rm -rf prof poze rafale; mkdir -p poze; /usr/bin/python3 rafale.py; node exif.js
  touch -d '2026-11-04 18:24:10' poze/Screenshot_20261104*; touch -d '2026-11-07 16:27' poze/Screenshot_20261107*; touch -d '2026-12-16 10:00' poze/IMG-20261216*; touch -d '2026-12-24 09:12' poze/IMG-20261224*
  node seed.js; node nume.js; node pastrez.js
fi
rm -rf ecrane; node ecrane.js ro; node ecrane.js en; node magazin.js; node feature.js
if [ -n "${CLIP:-}" ]; then
  for f in "$S"/famt/*.jpg; do t=thumbs/$(basename "$f"); [ -f "$t" ] || ffmpeg -v error -y -i "$f" -vf scale=300:-2 "$t"; done
  node clip-ecran.js; ffmpeg -v error -y -i clip/carte/0000.jpg -vf "crop=456:638:60:284" clip/coperta.jpg; node clip.js; cp clip/fr/00000.jpg ../clip/coperta-07-albumul-lunii.jpg
fi
echo "Gata. Uită-te la fiecare imagine din $S/creste/capturi înainte de încărcare."
