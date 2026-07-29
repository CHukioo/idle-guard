'use strict';

const { spawn } = require('child_process');

// Moves the cursor in a full circle starting from its current position.
// Uses mouse_event (injected input), which also resets the Windows idle
// timer — this is what keeps the lock-screen policy from kicking in.
// SetCursorPos alone would move the cursor without counting as activity.
function buildScript(durationMs, radius) {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IdleGuardMover {
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    public struct POINT { public int X; public int Y; }
    const uint MOVE = 0x0001;
    const uint ABSOLUTE = 0x8000;
    public static void Circle(int durationMs, int radius) {
        POINT p;
        GetCursorPos(out p);
        int w = GetSystemMetrics(0);
        int h = GetSystemMetrics(1);
        int cx = p.X - radius;
        int cy = p.Y;
        int steps = 72;
        int delay = durationMs / steps;
        for (int i = 1; i <= steps; i++) {
            double t = 2.0 * Math.PI * i / steps;
            int x = cx + (int)Math.Round(radius * Math.Cos(t));
            int y = cy + (int)Math.Round(radius * Math.Sin(t));
            if (x < 0) x = 0; if (x > w - 1) x = w - 1;
            if (y < 0) y = 0; if (y > h - 1) y = h - 1;
            mouse_event(MOVE | ABSOLUTE, x * 65535 / (w - 1), y * 65535 / (h - 1), 0, UIntPtr.Zero);
            System.Threading.Thread.Sleep(delay);
        }
    }
}
"@
[IdleGuardMover]::Circle(${durationMs}, ${radius})
`;
}

function moveMouseInCircle(durationMs = 5000, radius = 60) {
  const encoded = Buffer.from(buildScript(durationMs, radius), 'utf16le').toString('base64');
  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: 'ignore' }
    );
    child.on('exit', () => resolve());
    child.on('error', () => resolve());
  });
}

module.exports = { moveMouseInCircle };
