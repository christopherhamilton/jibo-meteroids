#!/bin/sh
# Builds the installer ZIP that BEacon accepts, then checks it.
#   sh tools/build.sh
# The file name carries the version, so a stale copy in Downloads cannot be
# mistaken for this build.
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -e "process.stdout.write(require('./manifest.json').version)")
KIT="../jibo-meteroids-kit-$VERSION.zip"
rm -f ../jibo-meteroids-kit.zip ../jibo-meteroids-kit-*.zip
zip -qr "$KIT" manifest.json icon.png README.md meteroids \
    -x "*.DS_Store" -x "*/node_modules/*"
node tools/check-zip.js "$KIT"
echo "  kit: $(du -h "$KIT" | cut -f1)  $KIT"
