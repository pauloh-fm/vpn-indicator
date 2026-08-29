#!/usr/bin/env bash
set -euo pipefail

EXIT_NODE="${1:-}"
ADGUARD_URL="${2:-}"
UUID="vpn-indicator@pauloh-fm.dev"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$UUID"
TARGET_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"

if [[ -z "$EXIT_NODE" ]]; then
  echo "Usage: $0 <tailscale-exit-node-ip-or-name> [adguard-url]" >&2
  exit 2
fi
if ! command -v tailscale >/dev/null; then
  echo "tailscale is required." >&2
  exit 1
fi

mkdir -p "$TARGET_DIR" "$HOME/.config/autostart"
cp -R "$SOURCE_DIR"/. "$TARGET_DIR"/
python3 - "$TARGET_DIR/extension.js" "$EXIT_NODE" "$ADGUARD_URL" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text().replace('__EXIT_NODE__', sys.argv[2]).replace('__ADGUARD_URL__', sys.argv[3] or 'http://127.0.0.1')
p.write_text(s)
PY
cat > "$HOME/.config/autostart/vpn-indicator.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=VPN Indicator
Comment=Enable VPN Indicator after GNOME login
Exec=sh -c "sleep 8; /usr/bin/gnome-extensions enable vpn-indicator@pauloh-fm.dev"
X-GNOME-Autostart-enabled=true
NoDisplay=true
EOF

echo "Installed. Log out and back in once, then the globe appears in the GNOME panel."
