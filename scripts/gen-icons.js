'use strict';

// Generates the app and tray icons without any image dependencies:
// draws RGBA pixels, encodes PNG via zlib, and assembles .ico files
// (BMP entries for small sizes, PNG entry for 256px).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ACCENT = [59, 130, 246]; // #3B82F6
const GRAY = [140, 146, 155];
const PLATE = [23, 26, 31]; // dark rounded-square background for the app icon

// ---------- drawing ----------

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function drawGlyph(size, color, withPlate) {
  const buf = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const scale = withPlate ? 0.72 : 1;
  const R = size * 0.36 * scale;
  const ringW = Math.max(size * 0.13 * scale, 1.7);
  const dotR = Math.max(size * 0.14 * scale, 1.4);
  const gapDeg = size >= 32 ? 34 : 0; // half-width of the arc gap
  const half = size / 2;
  const plateRad = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const d = Math.sqrt(dx * dx + dy * dy);

      let ring = clamp01(ringW / 2 - Math.abs(d - R) + 0.5);
      if (gapDeg && ring > 0) {
        // gap centered at the top-right (-45deg)
        let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
        let diff = Math.abs(ang + 45);
        if (diff > 180) diff = 360 - diff;
        if (diff < gapDeg) ring = 0;
      }
      const dot = clamp01(dotR - d + 0.5);
      const glyph = Math.max(ring, dot);

      let plate = 0;
      if (withPlate) {
        const qx = Math.max(Math.abs(dx) - (half - plateRad - 1), 0);
        const qy = Math.max(Math.abs(dy) - (half - plateRad - 1), 0);
        const pd = Math.sqrt(qx * qx + qy * qy) - plateRad;
        plate = clamp01(0.5 - pd);
      }

      const o = (y * size + x) * 4;
      // composite glyph over plate
      const r = color[0] * glyph + PLATE[0] * plate * (1 - glyph);
      const g = color[1] * glyph + PLATE[1] * plate * (1 - glyph);
      const b = color[2] * glyph + PLATE[2] * plate * (1 - glyph);
      const a = glyph + plate * (1 - glyph);
      buf[o] = Math.round(r);
      buf[o + 1] = Math.round(g);
      buf[o + 2] = Math.round(b);
      buf[o + 3] = Math.round(a * 255);
    }
  }
  return buf;
}

// ---------- PNG encoding ----------

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: none
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- ICO assembly ----------

function bmpEntryData(size, rgba) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // XOR + AND mask height
  header.writeUInt16LE(1, 12); // planes
  header.writeUInt16LE(32, 14); // bpp
  const xor = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const src = (size - 1 - y) * size * 4; // bottom-up
    for (let x = 0; x < size; x++) {
      const s = src + x * 4;
      const o = (y * size + x) * 4;
      xor[o] = rgba[s + 2]; // B
      xor[o + 1] = rgba[s + 1]; // G
      xor[o + 2] = rgba[s]; // R
      xor[o + 3] = rgba[s + 3]; // A
    }
  }
  const maskRowBytes = Math.ceil(size / 32) * 4;
  const and = Buffer.alloc(maskRowBytes * size); // all transparent handled by alpha
  return Buffer.concat([header, xor, and]);
}

function buildIco(entries) {
  // entries: [{ size, data }]
  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(entries.length, 4);
  const dirEntries = [];
  let offset = 6 + entries.length * 16;
  for (const e of entries) {
    const de = Buffer.alloc(16);
    de[0] = e.size >= 256 ? 0 : e.size;
    de[1] = e.size >= 256 ? 0 : e.size;
    de.writeUInt16LE(1, 4); // planes
    de.writeUInt16LE(32, 6); // bpp
    de.writeUInt32LE(e.data.length, 8);
    de.writeUInt32LE(offset, 12);
    offset += e.data.length;
    dirEntries.push(de);
  }
  return Buffer.concat([dir, ...dirEntries, ...entries.map((e) => e.data)]);
}

function makeIco(sizes, color, withPlate, pngFrom = 256) {
  return buildIco(
    sizes.map((size) => {
      const rgba = drawGlyph(size, color, withPlate);
      return {
        size,
        data: size >= pngFrom ? encodePng(size, rgba) : bmpEntryData(size, rgba),
      };
    })
  );
}

// ---------- output ----------

const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });

fs.writeFileSync(
  path.join(root, 'build', 'icon.ico'),
  makeIco([16, 24, 32, 48, 256], ACCENT, true)
);
fs.writeFileSync(
  path.join(root, 'assets', 'tray-active.ico'),
  makeIco([16, 24, 32], ACCENT, false)
);
fs.writeFileSync(
  path.join(root, 'assets', 'tray-paused.ico'),
  makeIco([16, 24, 32], GRAY, false)
);

console.log('Icons generated: build/icon.ico, assets/tray-active.ico, assets/tray-paused.ico');
