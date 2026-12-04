#!/usr/bin/env bash
# Construit l'APK Android (coque WebView + appli web dans assets/www).
# Outils (Ubuntu) : apt-get install aapt dalvik-exchange zipalign apksigner android-sdk-platform-23 openjdk
set -euo pipefail
cd "$(dirname "$0")"
ROOT=..
ANDROID_JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
OUT=build
KS=${KEYSTORE:-keystore/harmonica-blues.jks}
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/assets/www" "$OUT/res"

# 1. Appli web → assets/www
cp "$ROOT"/index.html "$ROOT"/manifest.webmanifest "$OUT/assets/www/"
cp -r "$ROOT"/css "$ROOT"/js "$ROOT"/data "$ROOT"/icons "$OUT/assets/www/"

# 2. Icônes du lanceur
cp -r res/* "$OUT/res/"
for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  dir="$OUT/res/mipmap-${d%%:*}"; mkdir -p "$dir"
  python3 - "$ROOT/icons/icon-512.png" "$dir/ic_launcher.png" "${d##*:}" <<'PY'
import sys
from PIL import Image
Image.open(sys.argv[1]).convert('RGBA').resize((int(sys.argv[3]),)*2, Image.LANCZOS).save(sys.argv[2])
PY
done

# 3. Java → .class → classes.dex
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" -d "$OUT/classes" $(find src -name '*.java') 2>&1 | grep -v "^warning" || true
dalvik-exchange --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"

# 4. Ressources + manifeste + assets → APK
aapt package -f -M AndroidManifest.xml -S "$OUT/res" -A "$OUT/assets" -I "$ANDROID_JAR" -F "$OUT/unsigned.apk"
(cd "$OUT" && aapt add -f unsigned.apk classes.dex >/dev/null)

# 5. Alignement + signature
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
if [ ! -f "$KS" ]; then
  mkdir -p "$(dirname "$KS")"
  keytool -genkeypair -keystore "$KS" -alias harmonica -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass harmonica -keypass harmonica -dname "CN=Harmonica Blues" 2>/dev/null
fi
apksigner sign --ks "$KS" --ks-key-alias harmonica --ks-pass pass:harmonica --key-pass pass:harmonica \
  --min-sdk-version 24 --out "$OUT/harmonica-blues.apk" "$OUT/aligned.apk"
apksigner verify "$OUT/harmonica-blues.apk"
ls -la "$OUT/harmonica-blues.apk"
