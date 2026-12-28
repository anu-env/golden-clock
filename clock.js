// SPDX-License-Identifier: GPL-2.0-or-later
// Golden Spiral Clock — GNOME Shell desktop widget (replaces the old Python/GTK app).
//
// Drawn with Cairo on an St.DrawingArea placed just above the shell's window
// group in uiGroup. Because plain actors inside global.window_group never map
// on GNOME 46 (that group is hidden; mutter paints window actors itself), we
// render above windows but punch out the rectangles of every normal window and
// turn input off whenever a window overlaps — visually and interactively it
// behaves like a desktop widget sitting behind windows.
//
// Frameless: no outer border, no header/footer text. Drag to move; position is
// saved in ~/.config/golden-spiral-clock-widget.json.
//
// GNOME 46-51 / Wayland notes:
//  - Dragging uses Clutter.PanGesture on Shell 49+ and falls back to legacy
//    button/motion signals on 46-48 (legacy signals are deprecated in 51).
//  - Window overlap keeps using stage-space frame rects (Mtk.Rectangle on 49+)
//    and shows/hides the whole clock when a normal app window overlaps it.
//  - The actor is inserted into Main.layoutManager.uiGroup above
//    global.window_group; both still exist in GNOME 51.
//  - Light/dark follows St.Settings color-scheme (mirrors the GSettings key).

import cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const CFG = GLib.build_filenamev([GLib.get_home_dir(), '.config', 'golden-spiral-clock-widget.json']);
// Default width; the user can change it in Preferences (schema key clock-size).
// No background surface: only the spiral geometry, labels, and hands are drawn
// over the wallpaper. Keeps the original 1016 : 1634 viewBox ratio.
const DEFAULT_SIZE = 185;
const SIZE_RATIO = 1634 / 1016;

const PHI = (1 + Math.sqrt(5)) / 2;
const W = 1000, H = W * PHI;
const PX = W / (PHI * Math.sqrt(5));      // spiral pole
const PY = PHI * (W - PX);
const R = 892;                            // radius of the 12 o'clock numeral
const K = Math.log(PHI) / (Math.PI / 2);  // radius shrinks by phi each quarter turn

const rad = d => d * Math.PI / 180;
const spiral = (deg, f) => f * R * Math.exp(-K * rad(deg));
const pt = (deg, r) => [PX + r * Math.sin(rad(deg)), PY - r * Math.cos(rad(deg))];

const THEMES = {
    light: {
        paper: [243, 239, 232, 0.62], tint: [234, 223, 203, 0.55],
        hand: [251, 249, 244, 0.80], ink: [42, 38, 34, 1], soft: [108, 100, 87, 1],
        muted: [169, 159, 143, 1], line: [143, 133, 117, 1], accent: [191, 127, 37, 1],
    },
    dark: {
        paper: [23, 20, 16, 0.60], tint: [39, 31, 20, 0.55],
        hand: [46, 40, 32, 0.80], ink: [237, 230, 217, 1], soft: [162, 152, 135, 1],
        muted: [110, 102, 85, 1], line: [128, 118, 100, 1], accent: [229, 166, 74, 1],
    },
};

// Precompute Fibonacci squares and quarter-circle arcs (same construction as
// the original clock.html).
function buildGeometry() {
    const squares = [], arcs = [];
    let x = 0, y = 0, w = W, h = H;
    for (let i = 0; i < 12; i++) {
        let s, sq, a;
        switch (i % 4) {
        case 0: s = w; sq = [x, y, s]; a = [x, y, x + s, y + s]; y += s; h -= s; break;
        case 1: s = h; sq = [x + w - s, y, s]; a = [x + w, y, x + w - s, y + s]; w -= s; break;
        case 2: s = w; sq = [x, y + h - s, s]; a = [x + s, y + h, x, y + h - s]; h -= s; break;
        default: s = h; sq = [x, y, s]; a = [x, y + h, x + s, y]; x += s; w -= s; break;
        }
        squares.push(sq);
        // Center of an SVG sweep=1 arc (clockwise on screen, y-down).
        const [x1, y1, x2, y2] = a;
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const dx = x2 - x1, dy = y2 - y1;
        const d = Math.hypot(dx, dy) / 2;
        const hh = Math.sqrt(Math.max(0, s * s - d * d));
        const ux = -dy / (2 * d), uy = dx / (2 * d);
        const c1 = [mx + ux * hh, my + uy * hh];
        const c2 = [mx - ux * hh, my - uy * hh];
        const cross = c => dx * (c[1] - y1) - dy * (c[0] - x1);
        const c = cross(c1) > 0 ? c1 : c2;
        let a1 = Math.atan2(y1 - c[1], x1 - c[0]);
        let a2 = Math.atan2(y2 - c[1], x2 - c[0]);
        while (a2 <= a1) a2 += Math.PI * 2;
        arcs.push({cx: c[0], cy: c[1], r: s, a1, a2});
    }
    return {squares, arcs};
}
const GEO = buildGeometry();

function setCol(cr, rgba, alpha = 1) {
    cr.setSourceRGBA(rgba[0] / 255, rgba[1] / 255, rgba[2] / 255, rgba[3] * alpha);
}

class Clock {
    constructor(settings) {
        this._settings = settings;
        const size = this._readSize();
        this._size = size;
        this._height = Math.round(size * SIZE_RATIO);
        this._area = new St.DrawingArea({reactive: true, track_hover: true});
        this._area.set_size(size, this._height);
        this._area.connect('repaint', area => {
            const cr = area.get_context();
            try {
                this._draw(cr);
            } finally {
                cr.$dispose();
            }
        });

        const {x, y} = this._loadPos();
        this._area.set_position(x, y);

        this._drag = null;
        this._panGesture = null;
        this._setupDrag();

        this._stSettings = St.Settings.get();
        this._settingsId = this._stSettings.connect('notify::color-scheme',
            () => this._area.queue_repaint());

        this._last = GLib.get_monotonic_time() / 1e6;
        this._handLen = {h: null, m: null, s: null};
        this._enabled = true;
        this._tick();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setupDrag() {
        // Clutter.PanGesture arrived in GNOME 49; use it when available so we
        // don't depend on legacy actor event signals (deprecated in GNOME 51).
        if (typeof Clutter.PanGesture === 'function') {
            const gesture = new Clutter.PanGesture();
            gesture.set_begin_threshold(0);
            gesture.connect('recognize', () => {
                this._drag = {x: this._area.x, y: this._area.y};
                return Clutter.EVENT_STOP;
            });
            gesture.connect('pan-update', () => {
                if (!this._drag) return;
                const delta = gesture.get_accumulated_delta_abs();
                const [nx, ny] = this._clamp(
                    this._drag.x + delta.get_x(),
                    this._drag.y + delta.get_y());
                this._area.set_position(nx, ny);
            });
            const endDrag = () => {
                if (!this._drag) return;
                this._drag = null;
                this._savePos();
            };
            gesture.connect('end', endDrag);
            gesture.connect('cancel', endDrag);
            this._area.add_action(gesture);
            this._panGesture = gesture;
            return;
        }

        // GNOME 46-48 fallback: direct Clutter event signals on the actor.
        this._area.connect('button-press-event', (_a, ev) => {
            if (ev.get_button() !== 1) return Clutter.EVENT_PROPAGATE;
            const [px, py] = ev.get_coords();
            this._drag = [px - this._area.x, py - this._area.y];
            return Clutter.EVENT_STOP;
        });
        this._area.connect('motion-event', (_a, ev) => {
            if (!this._drag) return Clutter.EVENT_PROPAGATE;
            const [px, py] = ev.get_coords();
            const [nx, ny] = this._clamp(px - this._drag[0], py - this._drag[1]);
            this._area.set_position(nx, ny);
            return Clutter.EVENT_STOP;
        });
        this._area.connect('button-release-event', () => {
            if (this._drag) {
                this._drag = null;
                this._savePos();
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _readSize() {
        let size = DEFAULT_SIZE;
        try {
            if (this._settings)
                size = this._settings.get_int('clock-size');
        } catch (e) {}
        return Math.max(100, Math.min(400, Math.round(size || DEFAULT_SIZE)));
    }

    setSize(size) {
        size = Math.max(100, Math.min(400, Math.round(size || DEFAULT_SIZE)));
        if (size === this._size)
            return;
        this._size = size;
        this._height = Math.round(size * SIZE_RATIO);
        this._area.set_size(size, this._height);
        const [x, y] = this._clamp(this._area.x, this._area.y);
        this._area.set_position(x, y);
        this._area.queue_repaint();
    }

    _theme() {
        // St.Settings mirrors org.gnome.desktop.interface color-scheme on both
        // X11 and Wayland; the enum is available in GNOME 46 through 51.
        const {colorScheme} = St.Settings.get();
        return colorScheme === St.SystemColorScheme.PREFER_DARK
            ? THEMES.dark : THEMES.light;
    }

    _loadPos() {
        const mon = Main.layoutManager.primaryMonitor;
        let x = mon.x + mon.width - this._size - 52;
        let y = mon.y + Math.floor((mon.height - this._height) / 2);
        try {
            const [ok, data] = GLib.file_get_contents(CFG);
            if (ok) {
                const d = JSON.parse(new TextDecoder().decode(data));
                if (Number.isFinite(d.x) && Number.isFinite(d.y)) {
                    x = d.x;
                    y = d.y;
                }
            }
        } catch (e) {}
        [x, y] = this._clamp(x, y);
        return {x, y};
    }

    _clamp(x, y) {
        const mon = Main.layoutManager.primaryMonitor;
        // Keep the widget fully on the primary monitor (with a small inset).
        x = Math.max(mon.x, Math.min(x, mon.x + mon.width - this._size));
        y = Math.max(mon.y, Math.min(y, mon.y + mon.height - this._height));
        return [Math.round(x), Math.round(y)];
    }

    _savePos() {
        try {
            const data = JSON.stringify({x: Math.round(this._area.x), y: Math.round(this._area.y), w: this._size, h: this._height});
            GLib.file_set_contents(CFG, data);
        } catch (e) {}
    }

    // True when a real app window on the active workspace overlaps the clock
    // rect. We hide the clock (instead of trying to clip/redraw around window
    // rectangles) whenever a window covers it, so it can never paint on top of
    // a window and never disappears because of phantom/invisible windows
    // (desktop icons window, hidden UTILITY windows, minimized windows, etc).
    _hasOverlappingWindow() {
        const ax = this._area.x, ay = this._area.y;
        const aw = this._size, ah = this._height;
        if (aw <= 0 || ah <= 0)
            return false;
        try {
            const ws = global.workspace_manager.get_active_workspace();
            for (const w of global.display.list_all_windows()) {
                try {
                    const type = w.get_window_type();
                    if (type !== Meta.WindowType.NORMAL &&
                        type !== Meta.WindowType.DIALOG &&
                        type !== Meta.WindowType.MODAL_DIALOG)
                        continue;
                    if (w.minimized || w.is_hidden())
                        continue;
                    if (typeof w.showing_on_its_workspace === 'function' &&
                        !w.showing_on_its_workspace())
                        continue;
                    const wws = w.get_workspace();
                    if (wws && wws !== ws && !w.is_on_all_workspaces())
                        continue;
                    const actor = w.get_compositor_private();
                    if (!actor || !actor.visible || actor.opacity === 0)
                        continue;
                    const r = w.get_frame_rect();
                    if (r.width < 2 || r.height < 2)
                        continue;
                    if (r.x < ax + aw && r.x + r.width > ax &&
                        r.y < ay + ah && r.y + r.height > ay)
                        return true;
                } catch (e) {}
            }
        } catch (e) {}
        return false;
    }

    setEnabled(enabled) {
        this._enabled = !!enabled;
        if (!this._enabled) {
            this._drag = null;
            this._area.visible = false;
            this._area.reactive = false;
        }
    }

    _shouldShowOnDesktop() {
        if (!this._enabled)
            return false;
        try {
            // Desktop-only: hide in the overview, on the lock screen, and as
            // soon as any non-minimized window is visible on this workspace.
            if (Main.sessionMode.isLocked || Main.overview.visible)
                return false;
        } catch (_e) {}
        if (this._hasOverlappingWindow())
            return false;
        return true;
    }

    _tick() {
        const visible = this._shouldShowOnDesktop();
        if (this._area.visible !== visible)
            this._area.visible = visible;
        if (!visible) {
            this._drag = null;
            this._area.reactive = false;
            return;
        }
        if (!this._area.reactive)
            this._area.reactive = true;
        this._drawState = this._computeState();
        this._area.queue_repaint();
    }

    _computeState() {
        const now = new Date();
        const whole = now.getSeconds();
        const S = whole + now.getMilliseconds() / 1000;
        const M = now.getMinutes() + S / 60;
        const Hh = (now.getHours() % 12) + M / 60;
        const aS = S * 6, aM = M * 6, aH = Hh * 30;

        const t = GLib.get_monotonic_time() / 1e6;
        const dt = Math.min(0.1, Math.max(0, t - this._last));
        this._last = t;
        const k = 1 - Math.exp(-dt / 0.07);
        const tgt = {h: spiral(aH, 0.636), m: spiral(aM, 0.81), s: spiral(aS, 1.08)};
        for (const key in tgt) {
            this._handLen[key] = this._handLen[key] === null
                ? tgt[key] : this._handLen[key] + (tgt[key] - this._handLen[key]) * k;
        }
        return {
            whole, aH, aM, aS,
            len: {...this._handLen},
            hour12: now.getHours() % 12,
            theme: this._theme(),
        };
    }

    _draw(cr) {
        if (!this._drawState) return;
        const st = this._drawState;
        const T = st.theme;
        // St.DrawingArea reuses its backing surface; clear it so everything not
        // drawn stays transparent and the wallpaper shows through.
        cr.save();
        cr.setOperator(cairo.Operator.CLEAR);
        cr.paint();
        cr.restore();

        cr.save();

        const scale = this._size / 1016;
        cr.scale(scale, scale);
        cr.translate(8, 8); // viewBox starts at -8,-8

        // No paper/tint surface panel: the clock is drawn straight onto the
        // wallpaper, so only lines, numerals and hands are visible.

        // Fibonacci squares
        cr.setLineWidth(1.3);
        setCol(cr, T.line, 0.55);
        for (const [sx, sy, s] of GEO.squares) {
            cr.rectangle(sx, sy, s, s);
            cr.stroke();
        }

        // dashed diagonals
        cr.save();
        cr.setDash([7, 9], 0);
        cr.setLineWidth(1.3);
        setCol(cr, T.line, 0.6);
        cr.moveTo(W, 0); cr.lineTo(0, H);
        cr.moveTo(0, W); cr.lineTo(W, H);
        cr.stroke();
        cr.restore();

        // Fibonacci labels on the four largest squares
        cr.selectFontFace('DejaVu Sans', cairo.FontSlant.NORMAL, cairo.FontWeight.NORMAL);
        cr.setFontSize(24);
        setCol(cr, T.muted);
        for (const [sx, sy, s] of GEO.squares.slice(0, 4))
            cr.moveTo(sx + 18, sy + 36), cr.showText(String(Math.round(s / W * 89)));

        // golden spiral
        cr.setLineCap(cairo.LineCap.ROUND);
        cr.setLineJoin(cairo.LineJoin.ROUND);
        cr.setLineWidth(4.5);
        setCol(cr, T.ink);
        cr.moveTo(GEO.arcs[0].cx + GEO.arcs[0].r * Math.cos(GEO.arcs[0].a1),
                  GEO.arcs[0].cy + GEO.arcs[0].r * Math.sin(GEO.arcs[0].a1));
        for (const a of GEO.arcs)
            cr.arc(a.cx, a.cy, a.r, a.a1, a.a2);
        cr.stroke();

        // this hour's arc
        {
            const a = GEO.arcs[(st.hour12 || 12) - 1];
            cr.setLineWidth(8);
            setCol(cr, T.accent);
            cr.arc(a.cx, a.cy, a.r, a.a1, a.a2);
            cr.stroke();
        }

        // thin ring for the second hand
        cr.setLineWidth(1.5);
        setCol(cr, T.line, 0.9);
        for (let d = 0; d <= 450; d += 3) {
            const [px, py] = pt(d, spiral(d, 1.08));
            if (d === 0) cr.moveTo(px, py); else cr.lineTo(px, py);
        }
        cr.stroke();

        // pole ring
        cr.setLineWidth(1.2);
        setCol(cr, T.line, 0.7);
        cr.arc(PX, PY, 70, 0, Math.PI * 2);
        cr.stroke();

        // sweep shade
        cr.moveTo(PX, PY);
        const n = Math.max(1, Math.ceil(st.aS / 2));
        for (let i = 0; i <= n; i++) {
            const a = st.aS * i / n;
            const [px, py] = pt(a, spiral(a, 1.08));
            cr.lineTo(px, py);
        }
        cr.closePath();
        setCol(cr, T.accent, 0.13);
        cr.fill();

        // second ticks
        for (let i = 0; i < 60; i++) {
            const [px, py] = pt(i * 6, spiral(i * 6, 1.178));
            cr.arc(px, py, i % 5 ? 4.5 : 9.5, 0, Math.PI * 2);
            setCol(cr, i <= st.whole ? T.accent : (i % 5 ? T.muted : T.ink));
            cr.fill();
        }

        // numerals on the spiral
        const onHour = Math.floor(st.whole / 5);
        cr.selectFontFace('DejaVu Serif', cairo.FontSlant.NORMAL, cairo.FontWeight.NORMAL);
        for (let num = 0; num < 12; num++) {
            const r = spiral(num * 30, 1);
            const [px, py] = pt(num * 30, r);
            const size = Math.max(r * 0.11, 26);
            cr.setFontSize(size);
            const txt = num === 0 ? '12' : String(num);
            const ext = cr.textExtents(txt);
            setCol(cr, num === onHour ? T.accent : T.ink);
            cr.moveTo(px - ext.width / 2 - ext.xBearing, py + ext.height / 2 - ext.yBearing);
            cr.showText(txt);
        }

        // hands: rotate around the pole
        const rotateAt = (deg, fn) => {
            cr.save();
            cr.translate(PX, PY);
            cr.rotate(rad(deg));
            fn();
            cr.restore();
        };

        // hour hand (rounded bar)
        rotateAt(st.aH, () => {
            const y0 = -st.len.h, hh = st.len.h + 50, w = 38, rx = 5;
            const x0 = -w / 2;
            cr.newSubPath();
            cr.arc(x0 + w - rx, y0 + rx, rx, -Math.PI / 2, 0);
            cr.arc(x0 + w - rx, y0 + hh - rx, rx, 0, Math.PI / 2);
            cr.arc(x0 + rx, y0 + hh - rx, rx, Math.PI / 2, Math.PI);
            cr.arc(x0 + rx, y0 + rx, rx, Math.PI, Math.PI * 1.5);
            cr.closePath();
            setCol(cr, T.hand);
            cr.fillPreserve();
            cr.setLineWidth(4);
            setCol(cr, T.ink);
            cr.stroke();
        });

        // minute hand
        rotateAt(st.aM, () => {
            cr.moveTo(-5, 40);
            cr.lineTo(5, 40);
            cr.lineTo(3.5, -st.len.m);
            cr.lineTo(-3.5, -st.len.m);
            cr.closePath();
            setCol(cr, T.ink);
            cr.fill();
        });

        // second hand with halo + dot
        rotateAt(st.aS, () => {
            cr.setLineWidth(3.5);
            cr.setLineCap(cairo.LineCap.ROUND);
            setCol(cr, T.accent);
            cr.moveTo(0, 60);
            cr.lineTo(0, -st.len.s);
            cr.stroke();
            cr.arc(0, -st.len.s, 26, 0, Math.PI * 2);
            setCol(cr, T.accent, 0.2);
            cr.fill();
            cr.arc(0, -st.len.s, 11, 0, Math.PI * 2);
            setCol(cr, T.accent);
            cr.fill();
        });

        // pole pin
        cr.arc(PX, PY, 18, 0, Math.PI * 2);
        setCol(cr, T.paper);
        cr.fillPreserve();
        cr.setLineWidth(4);
        setCol(cr, T.accent);
        cr.stroke();
        cr.arc(PX, PY, 5, 0, Math.PI * 2);
        setCol(cr, T.ink);
        cr.fill();

        // NB: the old outer frame rect and header/footer text are intentionally
        // gone — the clock is frameless and borderless now.
        cr.restore();
    }

    destroy() {
        if (this._timer) {
            GLib.source_remove(this._timer);
            this._timer = 0;
        }
        if (this._settingsId) {
            this._stSettings.disconnect(this._settingsId);
            this._settingsId = 0;
        }
        if (this._panGesture) {
            this._area.remove_action(this._panGesture);
            this._panGesture = null;
        }
        this._area.destroy();
    }
}

export class GoldenClockController {
    enable() {
        this._settings = this._settings || null;
        this._settingsId = 0;
        this._sizeId = 0;
        this._clock = new Clock(this._settings);
        if (this._settings) {
            this._clock.setEnabled(this._settings.get_boolean('show-golden-clock'));
            this._settingsId = this._settings.connect('changed::show-golden-clock', () => {
                this._clock?.setEnabled(this._settings.get_boolean('show-golden-clock'));
            });
            this._sizeId = this._settings.connect('changed::clock-size', () => {
                this._clock?.setSize(this._settings.get_int('clock-size'));
            });
        }
        // uiGroup is the only reliably mapped container. The clock hides itself
        // unless the active workspace is the bare desktop (no windows, overview
        // closed, session unlocked).
        Main.layoutManager.uiGroup.insert_child_above(this._clock._area, global.window_group);
    }

    disable() {
        if (this._settingsId) {
            try { this._settings?.disconnect(this._settingsId); } catch (_e) {}
            this._settingsId = 0;
        }
        if (this._sizeId) {
            try { this._settings?.disconnect(this._sizeId); } catch (_e) {}
            this._sizeId = 0;
        }
        if (this._clock) {
            if (this._clock._area.get_parent())
                this._clock._area.get_parent().remove_child(this._clock._area);
            this._clock.destroy();
            this._clock = null;
        }
    }
}
