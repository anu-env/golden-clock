# Golden Spiral Clock (`golden-clock@anu-env.github.io`)

Standalone GNOME Shell extension that draws a frameless golden-spiral clock on
the desktop. It is hidden while the overview, lock screen, or any normal app
window overlaps the desktop; drag it to move it (position is saved in
`~/.config/golden-spiral-clock-widget.json`).

The clock code is ported from the current `h-deck` clock implementation
(the `h-deck` extension's current `clock.js`, commit `f60aa39`), with the GNOME 47–51 / Wayland
compatibility changes below.

## Features

- Golden Spiral Clock drawn with Cairo on an `St.DrawingArea`.
- **Hide on overlap:** the whole clock hides as soon as a normal/dialog window
  overlaps its rectangle, so it never paints over app windows or steals clicks.
- **Drag to move:** Wayland-safe `Clutter.PanGesture` on GNOME 49+ (legacy
  button/motion events on GNOME 46–48); position saved to
  `~/.config/golden-spiral-clock-widget.json`.
- **Preferences:** on/off switch (`show-golden-clock`) and size slider
  (`clock-size`, 100–400 px, default 185 px).
- **Light/dark:** follows `St.Settings` `color-scheme` on X11 and Wayland.
- Works on GNOME 46, 47, 48, 49, 50 and 51 (47–50 checked against gjs.guide
  porting notes and gnome-shell/mutter sources; 46 and 51 runtime-tested).

## GNOME 47–51 porting notes

- **GNOME 51:** `disable()` stays synchronous (GNOME 51 throws if it is async).
- **GNOME 49+ dragging:** uses `Clutter.PanGesture` when present
  (`add_action()`), with `set_begin_threshold(0)` and stage-space accumulated
  delta. GNOME 46–48 use the legacy actor event-signal fallback.
- **Window-overlap detection:** stage-space `get_frame_rect()` (now
  `Mtk.Rectangle` on 49+; same fields, no `Meta.Rectangle` construction) plus
  `showing_on_its_workspace()`, `is_hidden()`, and compositor-actor visibility
  checks. Workspace/sticky filtering and non-normal window-type filtering are
  preserved.
- **Shell container:** inserted with
  `Main.layoutManager.uiGroup.insert_child_above(area, global.window_group)`;
  both `uiGroup` and `global.window_group` still exist in GNOME 51.
- **Light/dark:** uses `St.Settings.get()` /
  `notify::color-scheme` and `St.SystemColorScheme.PREFER_DARK` (available in
  46–51).
- Removed/renamed APIs from the 47–51 guides (`Clutter.Color`,
  `Clutter.ClickAction`/`TapAction`, `Meta.Rectangle`, `Shell.GLSLEffect`,
  `pointerWatcher`, St `vertical`) are not used here.

## Install

### From the zip

```bash
gnome-extensions install --force golden-clock.zip
gnome-extensions enable golden-clock@anu-env.github.io
```

On Wayland, log out and back in once after installing (GNOME Shell cannot be
replaced in place on Wayland). If `gnome-extensions install` is unavailable or
a shell is not running, unzip manually:

```bash
mkdir -p ~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io
unzip -o golden-clock.zip \
  -d ~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io
glib-compile-schemas ~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io/schemas
```

Then log out/in and enable it:
```bash
gnome-extensions enable golden-clock@anu-env.github.io
```

### From the extracted source (or repo)

```bash
./install.sh
```

This copies the extension into
`~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io`,
compiles its GSettings schema, and tries to enable it. Log out/in once on
Wayland.

## Preferences

Open Extension Manager → Golden Spiral Clock → Settings, or run:

```bash
gnome-extensions prefs golden-clock@anu-env.github.io
```

Preferences include:

- **Show Golden Spiral Clock** switch (`show-golden-clock`)
- **Clock size** slider (`clock-size`, 100–400 px)

GSettings schema: `org.gnome.shell.extensions.golden-clock`
(path `/org/gnome/shell/extensions/golden-clock/`).

## Uninstall

```bash
./uninstall.sh
```

This disables and removes
`~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io`.
The saved clock position at `~/.config/golden-spiral-clock-widget.json` is kept.

## Collect error logs (tester)

In the GNOME 51 test session, reproduce the issue and send
`~/golden-clock-gnome51-logs.txt`:

```bash
{
  echo "== versions =="
  gnome-shell --version
  gjs --version
  echo
  echo "== extension info =="
  gnome-extensions info golden-clock@anu-env.github.io
  echo
  echo "== settings =="
  gsettings --schemadir ~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io/schemas list-recursively org.gnome.shell.extensions.golden-clock 2>&1 || true
  echo
  echo "== user journal =="
  journalctl --user -b --no-pager -o short-iso 2>&1 | \
    grep -iE 'golden-clock|golden-spiral-clock|JS ERROR|gnome-shell.*(error|warning|critical)' | tail -n 400
  echo
  echo "== system journal (if readable) =="
  journalctl -b --no-pager -o short-iso _COMM=gnome-shell 2>&1 | tail -n 200
} > ~/golden-clock-gnome51-logs.txt 2>&1
```

Also useful: `Alt+F2`, type `lg`, Enter → **Errors** tab screenshot.

## Tested

- **GNOME 46** (nested X11 shell, `:2`): extension loads; clock renders; prefs
  window opens; show/hide setting hides and restores it; size 185↔300 resizes
  live; dragging moves the clock and saves position; a 400x400 overlap window
  hides the clock and closing it restores the clock; clean shell log.
- **GNOME 51.2 Wayland** (GNOME OS 51.2 VM under KVM, virtio-gpu): extension
  loads ACTIVE; clock renders; light and dark `St.Settings` palettes both
  verified; prefs window opens and its on/off switch and size slider were
  clicked (switch toggled setting, slider changed `clock-size` to 294);
  185↔300 resize verified by screenshot; `Clutter.PanGesture` drag moved the
  clock (-120,+80) and saved `{x,y}`; a partially overlapping normal window hid
  the whole clock and closing it restored it; `gnome-extensions disable/enable`
  ran cleanly with no JS errors.
- **Not runtime-tested:** GNOME 47, 48, 49, 50 (code checked against their
  gjs.guide porting guides and gnome-shell/mutter sources), multi-monitor and
  fractional-scaling layouts, and real hardware/seat input devices.

## License

GPL-2.0-or-later. See `LICENSE`.
