// world-news-20261127 entry (Node 22, standard library only).
//
// The program draws a one-page newspaper front page, "THE WORLD TODAY",
// summing up Friday 27 November 2026, and writes it to /output/entry.png
// as a 1024x1024 PNG. Everything is drawn in code: a 5x7 bitmap font, flat
// colour panels, and simple vector scenes. No network, no files read, no
// timestamps, no randomness — both runs write identical bytes.
//
// Stories (all reported on 27 November 2026):
//   1. Thanksgiving storm: nearly a million lose power on the US East Coast;
//      400+ flights cancelled; the 100th Macy's parade postponed.
//   2. Two Italian technicians killed in a drone strike in Kuwait blamed on
//      Iran; Tehran denies involvement.
//   3. Trump says Putin "would like to make a deal" to end the Ukraine war.
//   4. EU leaders fail to agree the 2028-2034 budget and a $49bn Ukraine loan.
//   5. In brief: AFP hit by a cyberattack; US clears SpaceX to launch up to
//      a million data-centre satellites; Duran Duran guitarist Andy Taylor
//      dies aged 65; New Zealand's official count puts Labour at 29.88%.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// PNG encoding (pure standard library)
// ---------------------------------------------------------------------------

const WIDTH = 1024;
const HEIGHT = 1024;

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function encodePng(rgb: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(HEIGHT * (1 + WIDTH * 3));
  for (let y = 0; y < HEIGHT; y++) {
    raw[y * (1 + WIDTH * 3)] = 0; // filter: none
    rgb.copy(raw, y * (1 + WIDTH * 3) + 1, y * WIDTH * 3, (y + 1) * WIDTH * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Canvas: a flat RGB buffer with drawing primitives
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

const PAPER: RGB = [246, 241, 227];
const INK: RGB = [20, 20, 20];
const RED: RGB = [178, 32, 44];
const BLUE: RGB = [29, 78, 137];
const DARK: RGB = [43, 50, 66];
const GREY: RGB = [110, 108, 100];
const YELLOW: RGB = [245, 197, 66];
const WHITE: RGB = [255, 255, 255];
const SKY: RGB = [58, 74, 102];
const SKY2: RGB = [90, 104, 128];
const ROOF: RGB = [120, 40, 32];

const px = new Uint8Array(WIDTH * HEIGHT * 3);

function fill(color: RGB): void {
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    px[i * 3] = color[0];
    px[i * 3 + 1] = color[1];
    px[i * 3 + 2] = color[2];
  }
}

function setPixel(x: number, y: number, color: RGB): void {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const i = (y * WIDTH + x) * 3;
  px[i] = color[0];
  px[i + 1] = color[1];
  px[i + 2] = color[2];
}

function rect(x: number, y: number, w: number, h: number, color: RGB): void {
  for (let yy = Math.max(0, y); yy < Math.min(HEIGHT, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(WIDTH, x + w); xx++) {
      setPixel(xx, yy, color);
    }
  }
}

function hline(x: number, y: number, w: number, color: RGB, t = 1): void {
  rect(x, y, w, t, color);
}

function vline(x: number, y: number, h: number, color: RGB, t = 1): void {
  rect(x, y, t, h, color);
}

function circle(cx: number, cy: number, r: number, color: RGB): void {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) setPixel(x, y, color);
    }
  }
}

function ring(cx: number, cy: number, r: number, color: RGB, t = 2): void {
  for (let a = 0; a < 360; a++) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      setPixel(Math.round(cx + (r + k) * Math.cos(rad)), Math.round(cy + (r + k) * Math.sin(rad)), color);
    }
  }
}

// Filled triangle (scanline).
function triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, color: RGB): void {
  const minY = Math.max(0, Math.min(y1, y2, y3));
  const maxY = Math.min(HEIGHT - 1, Math.max(y1, y2, y3));
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: Array<[number, number, number, number]> = [
      [x1, y1, x2, y2],
      [x2, y2, x3, y3],
      [x3, y3, x1, y1],
    ];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      }
    }
    if (xs.length >= 2) {
      const lo = Math.max(0, Math.floor(Math.min(...xs)));
      const hi = Math.min(WIDTH - 1, Math.ceil(Math.max(...xs)));
      for (let x = lo; x <= hi; x++) setPixel(x, y, color);
    }
  }
}

// Line by linear interpolation.
function line(x1: number, y1: number, x2: number, y2: number, color: RGB, t = 1): void {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x1 + ((x2 - x1) * i) / steps);
    const y = Math.round(y1 + ((y2 - y1) * i) / steps);
    rect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, color);
  }
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase; lowercase is rendered as uppercase)
// ---------------------------------------------------------------------------

const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  $: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '@': ['01110', '10001', '10111', '10101', '10110', '10000', '01110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawChar(ch: string, x: number, y: number, s: number, color: RGB): void {
  const glyph = GLYPHS[ch.toUpperCase()] ?? GLYPHS['?'];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 5; col++) {
      if (glyph[row][col] === '1') rect(x + col * s, y + row * s, s, s, color);
    }
  }
}

function textWidth(text: string, s: number): number {
  return text.length * 6 * s - s;
}

function drawText(text: string, x: number, y: number, s: number, color: RGB): number {
  for (let i = 0; i < text.length; i++) {
    drawChar(text[i], x + i * 6 * s, y, s, color);
  }
  return x + textWidth(text, s);
}

function drawCentred(text: string, cx: number, y: number, s: number, color: RGB): void {
  drawText(text, Math.round(cx - textWidth(text, s) / 2), y, s, color);
}

// Word-wrap into lines that fit maxWidth at scale s.
function wrap(text: string, maxWidth: number, s: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(next, s) <= maxWidth) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawPara(text: string, x: number, y: number, maxWidth: number, s: number, color: RGB, leading: number): number {
  let yy = y;
  for (const ln of wrap(text, maxWidth, s)) {
    drawText(ln, x, yy, s, color);
    yy += leading;
  }
  return yy;
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

// Storm over houses: dark sky, rain, lightning, two houses, a leaning pole.
function drawStorm(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), SKY2);
  // Clouds.
  circle(x + 90, y + 42, 46, DARK);
  circle(x + 150, y + 30, 56, DARK);
  circle(x + 230, y + 46, 44, DARK);
  circle(x + 420, y + 36, 50, DARK);
  circle(x + 500, y + 48, 42, DARK);
  // Lightning bolt.
  const bolt: Array<[number, number]> = [
    [x + 330, y + 10], [x + 306, y + 78], [x + 326, y + 78],
    [x + 300, y + 150], [x + 336, y + 82], [x + 316, y + 82],
  ];
  for (let i = 0; i < bolt.length; i++) {
    const [bx1, by1] = bolt[i];
    const [bx2, by2] = bolt[(i + 1) % bolt.length];
    line(bx1, by1, bx2, by2, YELLOW, 4);
  }
  // Rain: diagonal streaks.
  for (let i = 0; i < 46; i++) {
    const rx = x + ((i * 53) % (w - 20)) + 8;
    const ry = y + 60 + ((i * 37) % (h - 110));
    line(rx, ry, rx - 8, ry + 22, [190, 205, 225], 2);
  }
  // Ground.
  rect(x, y + h - 46, w, 46, [38, 44, 38]);
  // Houses: walls, roofs, dark windows.
  rect(x + 40, y + h - 118, 120, 72, [214, 196, 160]);
  triangle(x + 28, y + h - 118, x + 100, y + h - 158, x + 172, y + h - 118, ROOF);
  rect(x + 62, y + h - 96, 22, 22, DARK);
  rect(x + 118, y + h - 96, 22, 22, DARK);
  rect(x + 380, y + h - 104, 110, 58, [196, 178, 142]);
  triangle(x + 370, y + h - 104, x + 435, y + h - 138, x + 500, y + h - 104, ROOF);
  rect(x + 400, y + h - 86, 20, 20, DARK);
  rect(x + 450, y + h - 86, 20, 20, DARK);
  // Leaning power pole with a sagging wire.
  line(x + 540, y + h - 46, x + 556, y + h - 150, INK, 6);
  line(x + 556, y + h - 150, x + 300, y + h - 96, INK, 2);
  line(x + 556, y + h - 150, x + 596, y + h - 118, INK, 2);
  // Caption bar.
  rect(x, y + h - 30, w, 30, RED);
  drawCentred('NEARLY 1,000,000 WITHOUT POWER', x + w / 2, y + h - 22, 2, WHITE);
}

// Drone over radar rings: a quadcopter silhouette above concentric rings.
function drawDrone(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [232, 226, 210]);
  // Radar rings, fully inside the panel: centre sits 55px above the base.
  const rcx = x + w / 2;
  const rcy = y + h - 55;
  ring(rcx, rcy, 50, BLUE, 2);
  ring(rcx, rcy, 34, BLUE, 2);
  ring(rcx, rcy, 18, BLUE, 2);
  line(rcx, rcy, rcx + 34, rcy - 34, RED, 2);
  // Drone body and arms, upper half of the panel.
  const cx = x + w / 2;
  const cy = y + 40;
  rect(cx - 34, cy - 8, 68, 16, INK);
  rect(cx - 8, cy - 4, 16, 8, RED);
  line(cx - 30, cy - 4, cx - 58, cy - 20, INK, 4);
  line(cx + 30, cy - 4, cx + 58, cy - 20, INK, 4);
  line(cx - 30, cy + 4, cx - 58, cy + 20, INK, 4);
  line(cx + 30, cy + 4, cx + 58, cy + 20, INK, 4);
  circle(cx - 62, cy - 22, 12, GREY);
  circle(cx + 62, cy - 22, 12, GREY);
  circle(cx - 62, cy + 22, 12, GREY);
  circle(cx + 62, cy + 22, 12, GREY);
  // Blinking light.
  circle(cx, cy + 16, 4, RED);
}

// Small globe: circle with two latitude bands and a meridian.
function drawGlobe(x: number, y: number, r: number): void {
  circle(x, y, r, BLUE);
  ring(x, y, r, INK, 3);
  for (let a = 0; a < 360; a += 6) {
    const rad = (a * Math.PI) / 180;
    const pxr = Math.round(x + r * 0.55 * Math.cos(rad));
    const pyr = Math.round(y + r * Math.sin(rad));
    setPixel(pxr, pyr, PAPER);
  }
  line(x - r, y - Math.floor(r * 0.35), x + r, y - Math.floor(r * 0.35), PAPER, 2);
  line(x - r, y + Math.floor(r * 0.35), x + r, y + Math.floor(r * 0.35), PAPER, 2);
}

// ---------------------------------------------------------------------------
// Front page layout
// ---------------------------------------------------------------------------

function drawFrontPage(): void {
  fill(PAPER);
  const M = 28; // margin
  const RW = WIDTH - 2 * M; // 968

  // Masthead.
  drawCentred('THE WORLD TODAY', WIDTH / 2, 40, 7, INK);
  hline(M, 104, RW, INK, 3);
  drawCentred('FRIDAY, 27 NOVEMBER 2026', WIDTH / 2, 116, 3, RED);
  hline(M, 142, RW, INK, 6);
  hline(M, 152, RW, INK, 2);

  // ---- Lead story (left, wide column) ----
  const LX = M;
  const LW = 612;
  let y = 172;
  drawText('LEAD STORY', LX, y, 2, RED);
  y += 26;
  y = drawPara('STORM DARKENS THANKSGIVING', LX, y, LW, 5, INK, 44);
  y += 10;
  y = drawPara(
    'A powerful storm sweeps the US East Coast on Thanksgiving: nearly a million homes lose power, 400 flights are cancelled, and the 100th Macy\'s parade is postponed for the first time.',
    LX, y, LW, 2, INK, 18,
  );
  y += 16;
  drawStorm(LX, y, LW, 224);
  y += 224 + 18;

  // ---- Second lead under the picture ----
  drawText('THE GULF', LX, y, 2, RED);
  y += 24;
  y = drawPara('DRONES KILL TWO IN KUWAIT', LX, y, LW, 4, INK, 36);
  y += 8;
  y = drawPara(
    'Two Italian technicians die in a drone strike on a Kuwait air-defence station. Italy and Kuwait blame Iran; Tehran denies any role and calls the incident "a precooked recipe for war".',
    LX, y, LW, 2, INK, 18,
  );

  // ---- Right column ----
  const RX = M + LW + 24;
  const RW2 = WIDTH - M - RX; // 332
  let ry = 172;
  // Drone picture.
  drawDrone(RX, ry, RW2, 120);
  ry += 120 + 10;
  drawText('WAR AND DIPLOMACY', RX, ry, 2, RED);
  ry += 24;
  ry = drawPara('TRUMP: PUTIN WANTS A DEAL', RX, ry, RW2, 3, INK, 28);
  ry += 6;
  ry = drawPara(
    'President Trump says Vladimir Putin "would like to make a deal" to end the war in Ukraine.',
    RX, ry, RW2, 2, INK, 18,
  );
  ry += 12;
  hline(RX, ry, RW2, GREY, 1);
  ry += 12;
  ry = drawPara('EU BUDGET TALKS FAIL', RX, ry, RW2, 3, INK, 28);
  ry += 6;
  ry = drawPara(
    'EU leaders cannot agree the 2028-2034 budget or a $49bn Ukraine loan. Talks resume in December.',
    RX, ry, RW2, 2, INK, 18,
  );
  ry += 12;
  hline(RX, ry, RW2, GREY, 1);
  ry += 12;
  ry = drawPara('AFP HIT BY CYBERATTACK', RX, ry, RW2, 3, INK, 28);
  ry += 6;
  ry = drawPara(
    'News agency AFP takes its Forum platform offline after an overnight intrusion. No group claims it.',
    RX, ry, RW2, 2, INK, 18,
  );

  // Column divider.
  vline(M + LW + 12, 172, 600, GREY, 1);

  // ---- In brief strip ----
  const BY = 800;
  hline(M, BY, RW, INK, 6);
  drawText('IN BRIEF', M, BY + 14, 3, RED);
  drawGlobe(WIDTH - M - 26, BY + 30, 16);
  const briefs: Array<[string, string]> = [
    ['SPACE', 'US clears SpaceX to launch up to one million orbital data-centre satellites.'],
    ['MUSIC', 'Duran Duran guitarist Andy Taylor dies aged 65.'],
    ['NEW ZEALAND', 'Official count: Labour 29.88%, National on 40 seats.'],
    ['ASIA', 'Fire at a Bangkok oil refinery injures several; all units shut.'],
  ];
  const colW = Math.floor(RW / 4);
  for (let i = 0; i < briefs.length; i++) {
    const bx = M + i * colW;
    let by = BY + 52;
    drawText(briefs[i][0], bx, by, 2, BLUE);
    by += 22;
    drawPara(briefs[i][1], bx, by, colW - 16, 2, INK, 18);
    if (i > 0) vline(bx - 8, BY + 52, 130, GREY, 1);
  }

  // ---- Footer ----
  hline(M, 982, RW, INK, 2);
  drawCentred('THE WORLD TODAY  -  FRIDAY 27 NOVEMBER 2026  -  ONE DAY, FIVE CONTINENTS', WIDTH / 2, 992, 2, GREY);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main(): void {
  drawFrontPage();
  const png = encodePng(Buffer.from(px));
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'entry.png'), png);
}

main();
