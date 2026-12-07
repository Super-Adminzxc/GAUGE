#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-2.17.1}"
BACKEND="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$BACKEND/tools"
ZIP="$TOOLS/ZAP_${VERSION}_Core.zip"
DEST="$TOOLS/zap"
URL="https://github.com/zaproxy/zaproxy/releases/download/v${VERSION}/ZAP_${VERSION}_Core.zip"

mkdir -p "$TOOLS"

if [ ! -f "$ZIP" ]; then
  echo "Downloading $URL"
  curl -fL -A gauge-setup -o "$ZIP" "$URL"
fi

mkdir -p "$DEST"

if command -v unzip >/dev/null 2>&1; then
  unzip -o "$ZIP" -d "$DEST" >/dev/null
else
  python3 -m zipfile -e "$ZIP" "$DEST"
fi

chmod +x "$DEST/ZAP_${VERSION}/zap.sh"
echo "OWASP ZAP ${VERSION} installed: $DEST/ZAP_${VERSION}/zap.sh"
