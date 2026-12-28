#!/usr/bin/env bash
# Remove the standalone Golden Spiral Clock extension for the current user.
set -euo pipefail

UUID="golden-clock@anu-env.github.io"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
fi
rm -rf "$DEST"
echo "Removed $UUID (clock position at ~/.config/golden-spiral-clock-widget.json was kept)."
