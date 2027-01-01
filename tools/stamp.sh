#!/usr/bin/env bash
# Sella la versión de la app con el commit actual de git (version.json, js/version.js y sw.js).
# Lo ejecuta el despliegue automático; también sirve para publicar a mano.
set -euo pipefail
cd "$(dirname "$0")/.."
SHA="$(git rev-parse --short=7 HEAD)"
DATE="$(git log -1 --format=%cI)"
MSG="$(git log -1 --format=%s | sed 's/\\/\\\\/g; s/"/\\"/g')"
printf '{"version":"%s","date":"%s","message":"%s"}\n' "$SHA" "$DATE" "$MSG" > version.json
sed -i "s/^export const BUILD = .*/export const BUILD = '$SHA';/" js/version.js
sed -i "s/^const VERSION = .*/const VERSION = '$SHA';/" sw.js
echo "Versión $SHA"
