import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const EXIT_NODE = '__EXIT_NODE__';

export default class VpnIndicatorExtension extends Extension {
    enable() {
        this._vpnActive = false;
        this._busy = false;
        this._angle = 0;
        this._indicator = new PanelMenu.Button(0.0, 'VPN Indicator', false);
        this._indicator.set_style('padding-left: 4px; padding-right: 4px;');

        const iconFile = Gio.File.new_for_path(`${this.path}/icons/globe-symbolic.svg`);
        this._icon = new St.Icon({
            gicon: new Gio.FileIcon({file: iconFile}),
            icon_size: 16,
            style_class: 'system-status-icon',
            opacity: 128,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._indicator.add_child(this._icon);

        this._status = new PopupMenu.PopupMenuItem('Verificando…', {reactive: false});
        this._indicator.menu.addMenuItem(this._status);
        this._toggle = new PopupMenu.PopupSwitchMenuItem('VPN', false);
        this._toggle.connect('toggled', (_item, state) => {
            if (!this._busy && state !== this._vpnActive)
                this._setVpn(state);
        });
        this._indicator.menu.addMenuItem(this._toggle);
        Main.panel.addToStatusArea(this.uuid, this._indicator, 1, 'right');

        this._refresh();
        this._refreshTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
        this._spinTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            this._icon.rotation_angle_z = this._vpnActive ? (this._angle = (this._angle + 12) % 360) : 0;
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setVpn(enabled) {
        this._busy = true;
        this._status.label.text = enabled ? 'Ativando VPN…' : 'Desativando VPN…';
        const args = enabled
            ? ['set', `--exit-node=${EXIT_NODE}`, '--exit-node-allow-lan-access=true']
            : ['set', '--exit-node='];
        try {
            const proc = Gio.Subprocess.new(['/usr/bin/tailscale', ...args], Gio.SubprocessFlags.NONE);
            proc.wait_async(null, () => { this._busy = false; this._refresh(); });
        } catch (_) { this._busy = false; this._refresh(); }
    }

    _refresh() {
        try {
            const proc = Gio.Subprocess.new(['/usr/bin/tailscale', 'status', '--json'], Gio.SubprocessFlags.STDOUT_PIPE);
            proc.communicate_utf8_async(null, null, (p, result) => {
                try {
                    const [, out] = p.communicate_utf8_finish(result);
                    const state = JSON.parse(out);
                    const online = state.BackendState === 'Running';
                    this._vpnActive = state.ExitNodeStatus?.TailscaleIPs
                        ?.some(ip => ip.split('/')[0] === EXIT_NODE) || false;
                    this._busy = true;
                    this._toggle.setToggleState(this._vpnActive);
                    this._busy = false;
                    if (this._vpnActive) {
                        this._icon.opacity = 255;
                        this._status.label.text = 'VPN ligada — Exit Node em uso';
                    } else if (online) {
                        this._icon.opacity = 128;
                        this._status.label.text = 'VPN desligada';
                    } else {
                        this._icon.opacity = 96;
                        this._status.label.text = 'Tailscale desconectado';
                    }
                } catch (_) { this._status.label.text = 'Falha ao consultar Tailscale'; }
            });
        } catch (_) { this._status.label.text = 'Tailscale não encontrado'; }
    }

    disable() {
        if (this._refreshTimer) GLib.source_remove(this._refreshTimer);
        if (this._spinTimer) GLib.source_remove(this._spinTimer);
        this._indicator?.destroy();
        this._indicator = null;
    }
}
