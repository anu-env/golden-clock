// SPDX-License-Identifier: GPL-2.0-or-later
// Standalone Golden Spiral Clock extension. The clock implementation lives in
// clock.js and is shared with h-deck; this wrapper only owns the extension
// settings and the controller lifecycle.
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {GoldenClockController} from './clock.js';

export default class GoldenClockExtension extends Extension {
    enable() {
        const settings = this.getSettings();
        this._settings = settings;
        this._controller = new GoldenClockController();
        this._controller._settings = settings;
        this._controller.enable();
    }

    disable() {
        // Keep this synchronous: GNOME 51 rejects an async disable().
        if (this._controller) {
            this._controller.disable();
            this._controller = null;
        }
        this._settings = null;
    }
}
