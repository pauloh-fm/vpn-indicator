# vpn-indicator

A small GNOME Shell panel indicator for Tailscale Exit Nodes.

- Blue stationary globe: Tailscale is online, VPN exit routing is off.
- Green spinning globe: the configured Exit Node is active.
- Gray globe: Tailscale is disconnected.
- Popup toggle: turn VPN exit routing on/off. AdGuard/DNS is intentionally managed by the separate adguard-indicator project.
- Optional shortcut to an AdGuard Home dashboard.

## Requirements

- GNOME Shell 50
- Tailscale CLI installed and connected
- The current user must be allowed to change Tailscale preferences:

```bash
sudo tailscale set --operator=$USER
```

## Install

```bash
git clone https://github.com/pauloh-fm/vpn-indicator.git
cd vpn-indicator
./install.sh <exit-node-ip-or-magicdns-name> [adguard-url]
```

Example using placeholders:

```bash
./install.sh 100.64.0.10 http://100.64.0.10:3000
```

Log out and back in once after the first installation. The extension is enabled automatically at login.

## Privacy

No telemetry, network service, token, password, or private key is included. The extension only calls the local `tailscale` CLI and opens the optional URL supplied during installation.

## License

MIT
