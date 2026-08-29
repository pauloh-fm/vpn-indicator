import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const EXIT_NODE = '__EXIT_NODE__';
const ADGUARD_IP = '__ADGUARD_IP__';
const ADGUARD_URL = '__ADGUARD_URL__';

export default class VpnIndicatorExtension extends Extension {
    enable() {
        this._vpnActive = false;
        this._adguardActive = false;
        this._busy = false;
        this._angle = 0;

        this._indicator = new PanelMenu.Button(0.0, 'VPN and AdGuard', false);
        const box = new St.BoxLayout({style_class: 'panel-status-indicators-box'});

        this._shield = this._fileIcon('shield-symbolic.svg');
        this._globe = this._fileIcon('globe-symbolic.svg');
        this._globe.set_pivot_point(0.5, 0.5);
        box.add_child(this._shield);
        box.add_child(this._globe);
        this._indicator.add_child(box);

        this._vpnStatus = new PopupMenu.PopupMenuItem('VPN: verificando…', {reactive: false});
        this._indicator.menu.addMenuItem(this._vpnStatus);
        this._vpnToggle = new PopupMenu.PopupSwitchMenuItem('VPN', false);
        this._vpnToggle.connect('toggled', (_item, state) => {
            if (!this._busy && state !== this._vpnActive) this._setVpn(state);
        });
        this._indicator.menu.addMenuItem(this._vpnToggle);

        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._dnsStatus = new PopupMenu.PopupMenuItem('AdGuard: verificando…', {reactive: false});
        this._indicator.menu.addMenuItem(this._dnsStatus);
        this._dnsToggle = new PopupMenu.PopupSwitchMenuItem('AdGuard DNS', false);
        this._dnsToggle.connect('toggled', (_item, state) => {
            if (!this._busy && state !== this._adguardActive) this._setDns(state);
        });
        this._indicator.menu.addMenuItem(this._dnsToggle);
        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const panel = new PopupMenu.PopupMenuItem('Abrir AdGuard Home');
        panel.connect('activate', () => Gio.AppInfo.launch_default_for_uri(ADGUARD_URL, null));
        this._indicator.menu.addMenuItem(panel);

        Main.panel.addToStatusArea(this.uuid, this._indicator, 1, 'right');
        this._refresh();
        this._refreshTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => { this._refresh(); return GLib.SOURCE_CONTINUE; });
        this._spinTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            if (this._vpnActive) {
                this._angle = (this._angle + 12) % 360;
                this._globe.rotation_angle_z = this._angle;
            } else {
                this._angle = 0;
                this._globe.rotation_angle_z = 0;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _fileIcon(name) {
        const file = Gio.File.new_for_path(`${this.path}/icons/${name}`);
        return new St.Icon({
            gicon: new Gio.FileIcon({file}),
            icon_size: 16,
            style_class: 'system-status-icon',
            opacity: 112,
            y_align: Clutter.ActorAlign.CENTER,
        });
    }

    _run(args, done) {
        try {
            const proc = Gio.Subprocess.new(['/usr/bin/tailscale', ...args], Gio.SubprocessFlags.NONE);
            proc.wait_async(null, () => done());
        } catch (_) { done(); }
    }

    _setVpn(enabled) {
        this._busy = true;
        this._vpnStatus.label.text = enabled ? 'VPN: ativando…' : 'VPN: desativando…';
        const args = enabled ? ['set', `--exit-node=${EXIT_NODE}`, '--exit-node-allow-lan-access=true'] : ['set', '--exit-node='];
        this._run(args, () => { this._busy = false; this._refresh(); });
    }

    _setDns(enabled) {
        this._busy = true;
        this._dnsStatus.label.text = enabled ? 'AdGuard: ativando…' : 'AdGuard: desativando…';
        this._run(['set', `--accept-dns=${enabled}`], () => { this._busy = false; this._refresh(); });
    }

    _refresh() {
        const statusProc = Gio.Subprocess.new(['/usr/bin/tailscale', 'status', '--json'], Gio.SubprocessFlags.STDOUT_PIPE);
        statusProc.communicate_utf8_async(null, null, (p, result) => {
            try {
                const [, out] = p.communicate_utf8_finish(result);
                const state = JSON.parse(out);
                this._vpnActive = state.ExitNodeStatus?.TailscaleIPs?.some(ip => ip.split('/')[0] === EXIT_NODE) || false;
                this._globe.opacity = this._vpnActive ? 255 : 112;
                this._vpnStatus.label.text = this._vpnActive ? 'VPN: ligada' : 'VPN: desligada';
                this._syncToggle(this._vpnToggle, this._vpnActive);
            } catch (_) { this._vpnStatus.label.text = 'VPN: falha ao consultar'; }
        });

        const dnsProc = Gio.Subprocess.new(['/usr/bin/tailscale', 'dns', 'status'], Gio.SubprocessFlags.STDOUT_PIPE);
        dnsProc.communicate_utf8_async(null, null, (p, result) => {
            try {
                const [, out] = p.communicate_utf8_finish(result);
                this._adguardActive = out.includes('Tailscale DNS: enabled') && out.includes(ADGUARD_IP);
                this._shield.opacity = this._adguardActive ? 255 : 112;
                this._dnsStatus.label.text = this._adguardActive ? 'AdGuard: ligado' : 'AdGuard: desligado';
                this._syncToggle(this._dnsToggle, this._adguardActive);
            } catch (_) { this._dnsStatus.label.text = 'AdGuard: falha ao consultar'; }
        });
    }

    _syncToggle(toggle, state) {
        this._busy = true;
        toggle.setToggleState(state);
        this._busy = false;
    }

    disable() {
        if (this._refreshTimer) GLib.source_remove(this._refreshTimer);
        if (this._spinTimer) GLib.source_remove(this._spinTimer);
        this._indicator?.destroy();
        this._indicator = null;
    }
}
