// Minimalist Zen 3x3 grid icon for Sudoku Zen (original procedural artwork).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function blend(bg, fg, alpha) {
  const r = Math.round(((bg >> 16) & 255) * (1 - alpha) + ((fg >> 16) & 255) * alpha);
  const g = Math.round(((bg >> 8) & 255) * (1 - alpha) + ((fg >> 8) & 255) * alpha);
  const b = Math.round((bg & 255) * (1 - alpha) + (fg & 255) * alpha);
  return (r << 16) | (g << 8) | b;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.16;
  const size = n - pad * 2;
  const inner = size / 3;
  const outerStroke = n * 0.036;
  const innerStroke = n * 0.022;
  const bg = 0x2f5c4e;      // Calm deep jade green
  const paper = 0xf4f1ea;   // Warm washi paper
  const subtle = 0x4b7768;  // Softened secondary cell tone
  const accent = 0xd9e8e1;  // Gentle hint highlight cell

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let color = bg;
      const gx = x - pad;
      const gy = y - pad;
      if (gx >= 0 && gx <= size && gy >= 0 && gy <= size) {
        const cx = Math.min(2, Math.max(0, Math.floor(gx / inner)));
        const cy = Math.min(2, Math.max(0, Math.floor(gy / inner)));
        const lx = gx - cx * inner;
        const ly = gy - cy * inner;

        // Highlight one serene diagonal pattern to evoke a solved logic board.
        if (cx === 1 && cy === 1) color = accent;
        else if ((cx === 0 && cy === 0) || (cx === 2 && cy === 0) || (cx === 0 && cy === 2)) color = paper;
        else color = blend(bg, paper, 0.22);

        // Place clean geometric dot clues inside empty accent cells for visual balance.
        const distCenter = Math.hypot(lx - inner / 2, ly - inner / 2);
        if ((cx === 1 && cy === 1) && distCenter < inner * 0.19) color = bg;
        else if ((cx === 2 && cy === 2) && distCenter < inner * 0.15) color = paper;
        else if ((cx === 1 && cy === 0) && distCenter < inner * 0.13) color = subtle;
        else if ((cx === 2 && cy === 1) && distCenter < inner * 0.13) color = paper;

        // Crisp 3x3 Sudoku lines
        const onOuter = gx < outerStroke || gx > size - outerStroke || gy < outerStroke || gy > size - outerStroke;
        const onInnerX = Math.abs(gx - inner) < innerStroke / 2 || Math.abs(gx - inner * 2) < innerStroke / 2;
        const onInnerY = Math.abs(gy - inner) < innerStroke / 2 || Math.abs(gy - inner * 2) < innerStroke / 2;
        if (onOuter || onInnerX || onInnerY) color = bg;
      }
      // Subtle rounded frame outline inside the icon
      const borderX = Math.abs(gx) < outerStroke * 0.9 || Math.abs(gx - size) < outerStroke * 0.9;
      const borderY = Math.abs(gy) < outerStroke * 0.9 || Math.abs(gy - size) < outerStroke * 0.9;
      if ((borderX && gy >= -outerStroke * 0.9 && gy <= size + outerStroke * 0.9) ||
          (borderY && gx >= -outerStroke * 0.9 && gx <= size + outerStroke * 0.9)) {
        color = paper;
      }

      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated Zen Sudoku icons: 180, 192, 512');
