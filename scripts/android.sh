#!/usr/bin/env bash
# Build the native shell around the precompiled offline assets.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
: "${VEYRA_KEYSTORE:?Provide a PKCS12 keystore with alias veyra}"
: "${VEYRA_PASSWORD_FILE:?Supply the path to the private password file}"
tools="$ANDROID_HOME/build-tools/${BUILD_TOOLS:-35.0.0}"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
src=clients/android
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
output="build/Veyra-1.1.0.apk"
test -f build/device/static/match.wasm
mkdir -p "$work/classes" "$work/dex"
"$tools/aapt2" compile --dir "$src/res" -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest "$src/AndroidManifest.xml" -A build/device -o "$work/package.apk" "$work/res.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath "$platform" -d "$work/classes" "$src/Desk.java"
"$tools/d8" --min-api 26 --release --lib "$platform" --output "$work/dex" "$work/classes/dev/mrmohammad/veyra/"*.class
python - "$work" <<'PY'
from pathlib import Path
import sys
import zipfile
base=Path(sys.argv[1])
with zipfile.ZipFile(base/"package.apk","a") as apk:
    apk.write(base/"dex/classes.dex","classes.dex")
PY
"$tools/zipalign" -f -p 4 "$work/package.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$VEYRA_KEYSTORE" --ks-key-alias veyra --ks-pass "file:$VEYRA_PASSWORD_FILE" --v4-signing-enabled false --out "$output" "$work/aligned.apk"
"$tools/zipalign" -c 4 "$output"
"$tools/apksigner" verify --verbose --print-certs "$output"
