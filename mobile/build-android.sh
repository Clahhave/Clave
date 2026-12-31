#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-aab}" # aab (Google Play) ou apk (instalação direta)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

npm run sync-web
if [ ! -d "android" ]; then
  npx cap add android
else
  npx cap copy android
fi

python3 brand-android.py

cd android
if [ "$MODE" = "aab" ]; then
  ./gradlew bundleRelease --no-daemon
  OUT="app/build/outputs/bundle/release/app-release.aab"
  echo "Bundle gerado em: $SCRIPT_DIR/android/$OUT"
  if [ -n "${KEYSTORE_PATH:-}" ] && [ -n "${KEYSTORE_PASS:-}" ] && [ -n "${KEY_ALIAS:-}" ]; then
    jarsigner -verbose -sigalg SHA256withRSA -digestalg SHA-256 \
      -keystore "$KEYSTORE_PATH" \
      -storepass "$KEYSTORE_PASS" \
      -keypass "${KEY_PASS:-$KEYSTORE_PASS}" \
      "$OUT" "$KEY_ALIAS"
    echo "AAB assinado com sucesso para Google Play Console!"
  fi
else
  ./gradlew assembleRelease --no-daemon
  OUT="app/build/outputs/apk/release/app-release-unsigned.apk"
  echo "APK gerado em: $SCRIPT_DIR/android/$OUT"
fi
