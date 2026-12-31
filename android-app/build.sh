#!/usr/bin/env bash
# Genera la app Android a partir de la web. Uso: bash android-app/build.sh [número de versión]
# Requiere Node 24, Java 21 y el SDK de Android. El APK queda en android-app/senderal.apk
set -euo pipefail
cd "$(dirname "$0")"
CODE="${1:-1}"
rm -rf www android
mkdir www
cp -r ../index.html ../legal.html ../comprar.html ../sw.js ../version.json ../manifest.webmanifest ../css ../js ../icons ../vendor www/
[ -d node_modules ] || npm ci --no-audit --no-fund
cp node_modules/@capacitor/core/dist/capacitor.js www/
sed -i 's#<head>#<head>\n  <script src="capacitor.js"></script>#' www/index.html
grep -q capacitor.js www/index.html
npx cap add android
# Sin EmojiCompat: pide una fuente a Google Play y, si ese servicio se reinicia (al actualizarse),
# Android cierra la app que lo está usando, también a mitad de una ruta. La app no usa emojis.
MANIFEST=android/app/src/main/AndroidManifest.xml
sed -i 's#<manifest #<manifest xmlns:tools="http://schemas.android.com/tools" #' "$MANIFEST"
sed -i 's#</application>#    <provider android:name="androidx.startup.InitializationProvider" android:authorities="${applicationId}.androidx-startup" android:exported="false" tools:node="merge">\n            <meta-data android:name="androidx.emoji2.text.EmojiCompatInitializer" tools:node="remove" />\n        </provider>\n    </application>#' "$MANIFEST"
grep -q EmojiCompatInitializer "$MANIFEST"
RES=android/app/src/main/res
rm -rf "$RES/mipmap-anydpi-v26"
for f in "$RES"/mipmap-*/ic_launcher*.png; do cp ../icons/icon-192.png "$f"; done
cat > "$RES/drawable/ic_track.xml" <<'X'
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF" android:pathData="M2,19 L9,6 L13,13 L15.5,9.5 L22,19 Z"/>
</vector>
X
sed -i 's#</resources>#    <string name="capacitor_background_geolocation_notification_channel_name">Seguimiento de la ruta</string>\n    <string name="capacitor_background_geolocation_notification_icon">drawable/ic_track</string>\n</resources>#' "$RES/values/strings.xml"
sed -i "s/versionCode 1\b/versionCode $CODE/; s/versionName \"[^\"]*\"/versionName \"1.$CODE\"/" android/app/build.gradle
cd android
./gradlew --no-daemon -q assembleDebug
OUT=app/build/outputs/apk/debug/app-debug.apk
! grep -rq 'EmojiCompatInitializer' app/build/intermediates/merged_manifests/debug || { echo 'EmojiCompat sigue en la app'; exit 1; }
# Con una firma propia (secretos del repositorio) las versiones nuevas se instalan encima sin perder datos
if [ -n "${KEYSTORE_B64:-}" ]; then
  TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
  KS="$(mktemp)"; echo "$KEYSTORE_B64" | base64 -d > "$KS"
  "$TOOLS/apksigner" sign --ks "$KS" --ks-pass env:KEYSTORE_PASS "$OUT"
  rm -f "$KS"
fi
cp "$OUT" ../senderal.apk
