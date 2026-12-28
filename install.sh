#!/usr/bin/env bash
# Install the standalone Golden Spiral Clock extension for the current user.
set -euo pipefail

UUID="golden-clock@anu-env.github.io"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

mkdir -p "$DEST"
rm -rf "$DEST/schemas"
cp "$SRC/metadata.json" "$SRC/extension.js" "$SRC/clock.js" "$SRC/prefs.js" \
   "$SRC/LICENSE" "$SRC/README.md" "$DEST/"
if [ -f "$SRC/install.sh" ]; then cp "$SRC/install.sh" "$DEST/"; fi
if [ -f "$SRC/uninstall.sh" ]; then cp "$SRC/uninstall.sh" "$DEST/"; fi
mkdir -p "$DEST/schemas"
cp "$SRC"/schemas/*.xml "$DEST/schemas/"
if command -v glib-compile-schemas >/dev/null 2>&1; then
    glib-compile-schemas "$DEST/schemas"
else
    echo "warning: glib-compile-schemas not found; settings schema was not compiled" >&2
fi

echo "Installed $UUID -> $DEST"
if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions enable "$UUID" 2>/dev/null || true
fi
echo "On Wayland, log out and back in once, then run:"
echo "  gnome-extensions enable $UUID"
echo "  gnome-extensions prefs $UUID   # on/off switch and size slider"
