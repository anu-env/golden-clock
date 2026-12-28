// SPDX-License-Identifier: GPL-2.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class GoldenClockPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_search_enabled(false);

        const page = new Adw.PreferencesPage({
            title: 'Golden Spiral Clock',
            icon_name: 'preferences-system-symbolic',
        });

        const clockGroup = new Adw.PreferencesGroup({
            title: 'Golden Spiral Clock',
            description: 'Show or hide the desktop clock and adjust its size.',
        });

        const showRow = new Adw.ActionRow({
            title: 'Show Golden Spiral Clock',
            subtitle: 'Show the clock on the desktop when no windows are open.',
        });
        const showSwitch = new Gtk.Switch({
            active: settings.get_boolean('show-golden-clock'),
            valign: Gtk.Align.CENTER,
        });
        settings.bind('show-golden-clock', showSwitch, 'active', Gio.SettingsBindFlags.DEFAULT);
        showRow.add_suffix(showSwitch);
        showRow.activatable_widget = showSwitch;
        clockGroup.add(showRow);

        const scale = new Gtk.Scale({
            orientation: Gtk.Orientation.HORIZONTAL,
            adjustment: new Gtk.Adjustment({
                lower: 100,
                upper: 400,
                step_increment: 5,
                page_increment: 25,
                value: settings.get_int('clock-size'),
            }),
            digits: 0,
            draw_value: true,
            value_pos: Gtk.PositionType.RIGHT,
            hexpand: true,
            width_request: 240,
            valign: Gtk.Align.CENTER,
        });
        settings.bind('clock-size', scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        const sizeRow = new Adw.ActionRow({
            title: 'Clock size',
            subtitle: 'Width in pixels',
            activatable_widget: scale,
        });
        sizeRow.add_suffix(scale);
        clockGroup.add(sizeRow);

        page.add(clockGroup);
        window.add(page);
    }
}
