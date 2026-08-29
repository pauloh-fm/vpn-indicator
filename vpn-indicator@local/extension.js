import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const EXIT_NODE = '__EXIT_NODE__';
const ADGUARD_URL = '__ADGUARD_URL__';

const VpnIndicator = GObject.registerClass(
class VpnIndicator extends PanelMenu.Button {
    constructor(extensionPath) {
        super(0.0, 'VPN Indicator');
        this._extensionPath = extensionPath;
        this._vpnActive = false;
        this._busy = false;
        this._angle = 0;

        const iconFile = Gio.File.new_for_path(`${extensionPath}/icons/globe-symbolic.svg`);
        this._icon = new St.Icon({
            gicon: new Gio.FileIcon({file: iconFile}),
            icon_size: 18,
            style: 'color: #9ca3af;',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._icon);

        this._status = new PopupMenu.PopupMenuItem('Verificando…', {reactive: false});
        this.menu.addMenuItem(this._status);

        this._toggle = new PopupMenu.PopupSwitchMenuItem('VPN', false);
        this._toggle.connect('toggled', (_item, state) => {
            if (!this._busy && state !== this._vpnActive)
                this._setVpn(state);
        });
        this.menu.addMenuItem(this._toggle);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const panel = new PopupMenu.PopupMenuItem('Abrir AdGuard Home');
        panel.connect('activate', () => Gio.AppInfo.launch_default_for_uri(ADGUARD_URL, null));
        this.menu.addMenuItem(panel);

        this._refresh();
        this._refreshTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
        this._spinTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            if (this._vpnActive) {
                this._angle = (this._angle + 12) % 360;
                this._icon.rotation_angle_z = this._angle;
            } else {
                this._angle = 0;
                this._icon.rotation_angle_z = 0;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setVpn(enabled) {
        const args = enabled
            ? ['set', `--exit-node=${EXIT_NODE}`, '--exit-node-allow-lan-access=true']
            : ['set', '--exit-node='];
        this._busy = true;
        this._status.label.text = enabled ? 'Ativando VPN…' : 'Desativando VPN…';
        try {
            const proc = Gio.Subprocess.new(['/usr/bin/tailscale', ...args], Gio.SubprocessFlags.STDERR_PIPE);
            proc.wait_async(null, () => {
                this._busy = false;
                this._refresh();
            });
        } catch (_) {
            this._busy = false;
            this._refresh();
        }
    }

    _refresh() {
        try {
            const proc = Gio.Subprocess.new(
                ['/usr/bin/tailscale', 'status', '--json'],
                Gio.SubprocessFlags.STDOUT_PIPE
            );
            proc.communicate_utf8_async(null, null, (p, result) => {
                try {
                    const [, out] = p.communicate_utf8_finish(result);
                    const state = JSON.parse(out);
                    const online = state.BackendState === 'Running';
                    const vpnActive = state.ExitNodeStatus?.TailscaleIPs?.includes(EXIT_NODE) || false;
                    this._vpnActive = vpnActive;
                    this._busy = true;
                    this._toggle.setToggleState(vpnActive);
                    this._busy = false;

                    if (vpnActive) {
                        this._icon.set_style('color: #22c55e;');
                        this._status.label.text = 'VPN ligada — Exit Node em uso';
                        this.accessible_name = 'VPN ligada';
                    } else if (online) {
                        this._icon.set_style('color: #38bdf8;');
                        this._status.label.text = 'VPN desligada — Tailscale e AdGuard ativos';
                        this.accessible_name = 'VPN desligada, AdGuard ativo';
                    } else {
                        this._icon.set_style('color: #9ca3af;');
                        this._status.label.text = 'Tailscale desconectado';
                        this.accessible_name = 'Tailscale desconectado';
                    }
                } catch (_) {
                    this._status.label.text = 'Não foi possível consultar o Tailscale';
                }
            });
        } catch (_) {
            this._status.label.text = 'Tailscale não encontrado';
        }
    }

    destroy() {
        if (this._refreshTimer)
            GLib.source_remove(this._refreshTimer);
        if (this._spinTimer)
            GLib.source_remove(this._spinTimer);
        super.destroy();
    }
});

export default class VpnIndicatorExtension extends Extension {
    enable() {
        this._indicator = new VpnIndicator(this.path);
        Main.panel.addToStatusArea(this.uuid, this._indicator, 1, 'right');
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
