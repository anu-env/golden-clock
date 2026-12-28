# Golden Spiral Clock (`golden-clock@anu-env.github.io`)

A frameless golden-spiral analog clock drawn directly on the GNOME desktop.

![Golden Spiral Clock on the GNOME desktop](screenshot.png)

## Supported versions

- Tested on GNOME 46 (X11) and GNOME 51.2 (Wayland, VM).
- Declared for GNOME 46–51; versions 47–50 are untested.

## Install

```bash
gnome-extensions install --force golden-clock.zip
```

Log out and back in, then enable the extension:

```bash
gnome-extensions enable golden-clock@anu-env.github.io
```

## Settings

Open settings with Extension Manager, or run:

```bash
gnome-extensions prefs golden-clock@anu-env.github.io
```

- **Show Golden Spiral Clock** switches the clock on or off.
- **Clock size** adjusts the width from 100 to 400 px (default 185 px).
- Drag the clock to move it; its position is saved in
  `~/.config/golden-spiral-clock-widget.json`.
- Light/dark colors follow the system color scheme.

## Uninstall

```bash
gnome-extensions disable golden-clock@anu-env.github.io
rm -rf ~/.local/share/gnome-shell/extensions/golden-clock@anu-env.github.io
rm -f ~/.config/golden-spiral-clock-widget.json
```

## Known limits

- Hides when a window overlaps it.
- Blocks clicks on desktop items under it.
- May draw over some popups.
- Multi-monitor and fractional scaling are untested.

## Troubleshooting

If something goes wrong, check that the extension is enabled and collect logs:

```bash
gnome-extensions info golden-clock@anu-env.github.io
journalctl --user -b --no-pager -o short-iso | \
  grep -iE 'golden-clock|JS ERROR' | tail -n 200 > ~/golden-clock.log
```

## License

GPL-2.0-or-later. See `LICENSE`.
