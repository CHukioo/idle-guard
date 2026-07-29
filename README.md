<p align="center">
  <img src="screenshot/icon.png" width="96" alt="IdleGuard icon" />
</p>

<h1 align="center">IdleGuard</h1>

Keeps your PC from locking by moving the mouse cursor in a circle when no user activity is detected.

<p align="center">
  <img src="screenshot/image.png" width="440" alt="IdleGuard settings window" />
</p>

## How it works

- IdleGuard watches system-wide input activity. When you have been idle longer than the configured
  threshold, it moves the cursor in a full circle (5 seconds per revolution) starting from its
  current position — no clicks, just movement.
- The movement is injected as real input (`mouse_event`), so Windows resets its idle timer and the
  lock-screen policy never triggers.
- A global hotkey (default **Ctrl + Shift + F6**) toggles the protection on/off from anywhere.
- The app lives in the system tray. Closing the settings window keeps it running; use the tray
  menu to reopen settings or quit.
- Settings are saved to `%APPDATA%/idleguard/settings.json` and persist across restarts.

## Settings

| Setting | Description |
| --- | --- |
| Protection | Master on/off switch (same as the hotkey) |
| Idle time before moving | How long with no activity before the cursor moves (seconds or minutes) |
| Toggle hotkey | Choose between Ctrl+Shift+F6, Ctrl+Alt+F6, Alt+Shift+F6, Ctrl+F6 |
| Launch at startup | Start IdleGuard automatically when you sign in |

## Development

```powershell
npm install
npm run icons      # generate app/tray icons (required after a fresh clone)
npm start          # run in dev mode
```

## Building the installer

```powershell
npm run dist
```

This regenerates the icons and produces `dist/IdleGuard-Setup-<version>.exe` — a one-click NSIS
installer (per-user, no admin rights needed) that users can download and run directly.
