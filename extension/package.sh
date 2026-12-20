#!/bin/bash
# Makes pagetuck-extension.zip, ready for the Chrome Web Store.
set -e
cd "$(dirname "$0")/.."
rm -f pagetuck-extension.zip
zip -qr pagetuck-extension.zip manifest.json index.html privacy.html icon.svg LICENSE css js vendor \
  extension/background.js extension/icon-*.png -x '*.DS_Store'
echo "Created pagetuck-extension.zip"
