#!/usr/bin/env bash
# Trae la última versión de git y la publica si pasa las pruebas. La llama el temporizador cada 5 minutos.
set -euo pipefail
export PATH="$PATH:/snap/bin"
APP=/opt/senderal
WEB=/var/www/senderal
BRANCH="${BRANCH:-main}"
cd "$APP"
git fetch -q origin "$BRANCH"
NEW="$(git rev-parse FETCH_HEAD)"
[ "${1:-}" != "--force" ] && [ -f .git/publicado ] && [ "$(cat .git/publicado)" = "$NEW" ] && exit 0
git checkout -q -f --detach "$NEW"
npm test --silent >/tmp/senderal-test.log 2>&1 || { echo "Las pruebas fallan: no se publica ($NEW)"; cat /tmp/senderal-test.log; exit 1; }
bash tools/stamp.sh >/dev/null
# Solo lo que es público: ni el servidor ni las pruebas
rsync -a --delete \
  index.html comprar.html legal.html sw.js version.json manifest.webmanifest css js icons vendor "$WEB/"
git checkout -q -- .
echo "$NEW" > .git/publicado
systemctl try-restart senderal-api.service || true
echo "Publicado $NEW"
