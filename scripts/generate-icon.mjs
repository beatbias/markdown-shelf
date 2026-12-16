import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { deflateSync } from 'zlib';

// CRC32 계산 (PNG 청크 무결성)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaPixels) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgbaPixels.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function signedDistRoundRect(px, py, cx, cy, halfW, halfH, r) {
  const dx = Math.abs(px - cx) - (halfW - r);
  const dy = Math.abs(py - cy) - (halfH - r);
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inDist = Math.min(Math.max(dx, dy), 0);
  return outDist + inDist - r;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

/**
 * 정규화 좌표 u, v in [0, 1] 에서 Markdown Shelf 아이콘 색상을 평가한다.
 * 딥 블루 라운드 스퀘어 + 접힌 흰색 문서 페이지 + 진한 블루 'M' 및 스카이블루 하향 화살표.
 */
function sampleIconColor(u, v) {
  const bgDist = signedDistRoundRect(u, v, 0.5, 0.5, 0.455, 0.455, 0.19);
  if (bgDist > 0) {
    return [0, 0, 0, 0];
  }

  // 배경 그라데이션 (#1d4ed8 -> #0f172a / 대각 포인트 #0284c7)
  const t = Math.max(0, Math.min(1, u * 0.45 + v * 0.55));
  let r = 30 + (1 - t) * 24 + u * 10;
  let g = 58 + (1 - t) * 68 + (1 - v) * 18;
  let b = 158 + (1 - t) * 84;

  // 미묘한 내부 하이라이트 링
  if (bgDist > -0.022) {
    r = Math.min(255, r + 35);
    g = Math.min(255, g + 45);
    b = Math.min(255, b + 55);
  }

  // 문서 페이지 본체 영역 (우상단 모서리 접힘)
  const docLeft = 0.21;
  const docRight = 0.79;
  const docTop = 0.17;
  const docBottom = 0.83;
  const foldSize = 0.15;

  const docRectDist = signedDistRoundRect(
    u,
    v,
    (docLeft + docRight) / 2,
    (docTop + docBottom) / 2,
    (docRight - docLeft) / 2,
    (docBottom - docTop) / 2,
    0.05
  );
  const inFoldCut = u - (docRight - foldSize) + (docTop + foldSize - v) > foldSize;

  // 문서 하단 은은한 그림자
  const shadowDist = signedDistRoundRect(
    u,
    v,
    (docLeft + docRight) / 2 + 0.012,
    (docTop + docBottom) / 2 + 0.02,
    (docRight - docLeft) / 2,
    (docBottom - docTop) / 2,
    0.05
  );
  if (shadowDist <= 0 && (docRectDist > 0 || inFoldCut)) {
    r *= 0.68;
    g *= 0.68;
    b *= 0.68;
  }

  if (docRectDist <= 0 && !inFoldCut) {
    // 흰색 문서 배경 (#ffffff -> #eff6ff)
    r = 252 - v * 12;
    g = 253 - v * 8;
    b = 255;

    // 접힌 삼각형 플랩
    const inFlap =
      u >= docRight - foldSize &&
      v <= docTop + foldSize &&
      u - (docRight - foldSize) + (docTop + foldSize - v) <= foldSize;
    if (inFlap) {
      r = 191;
      g = 219;
      b = 254;
    }

    // 상단 장식 라인 (문서 제목 바 표현)
    const headerBarDist = signedDistRoundRect(u, v, 0.42, 0.295, 0.145, 0.022, 0.015);
    if (headerBarDist <= 0) {
      r = 147;
      g = 197;
      b = 253;
    }

    // 굵은 'M' 심볼 (좌측)
    const stroke = 0.036;
    const mLeftX = 0.305;
    const mRightX = 0.545;
    const mMidX = 0.425;
    const mTopY = 0.43;
    const mBotY = 0.71;
    const mMidY = 0.585;

    const dM = Math.min(
      distToSegment(u, v, mLeftX, mBotY, mLeftX, mTopY),
      distToSegment(u, v, mLeftX, mTopY, mMidX, mMidY),
      distToSegment(u, v, mMidX, mMidY, mRightX, mTopY),
      distToSegment(u, v, mRightX, mTopY, mRightX, mBotY)
    );
    if (dM <= stroke) {
      r = 23;
      g = 37;
      b = 84;
    }

    // 하향 화살표 (우측, Markdown 심볼)
    const arrowX = 0.665;
    const dArrowStem = distToSegment(u, v, arrowX, 0.43, arrowX, 0.64);
    const inArrowHead =
      v >= 0.59 &&
      v <= 0.725 &&
      Math.abs(u - arrowX) <= ((0.725 - v) / (0.725 - 0.59)) * 0.09;
    if (dArrowStem <= 0.032 || inArrowHead) {
      r = 2;
      g = 132;
      b = 199;
    }
  }

  return [Math.round(r), Math.round(g), Math.round(b), 255];
}

/**
 * 슈퍼샘플링으로 안티앨리어싱된 지정 크기의 PNG 아이콘 버퍼를 생성한다.
 */
function renderIconPng(size, samples = 4) {
  const pixels = Buffer.alloc(size * size * 4);
  const totalSamples = samples * samples;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [r, g, b, a] = sampleIconColor(u, v);
          sr += r * a;
          sg += g * a;
          sb += b * a;
          sa += a;
        }
      }

      const idx = (y * size + x) * 4;
      if (sa > 0) {
        pixels[idx] = Math.round(sr / sa);
        pixels[idx + 1] = Math.round(sg / sa);
        pixels[idx + 2] = Math.round(sb / sa);
        pixels[idx + 3] = Math.round(sa / totalSamples);
      }
    }
  }

  return encodePng(size, size, pixels);
}

/**
 * 16, 32, 48, 256 멀티 해상도 PNG를 내장한 Windows 표준 ICO 파일을 생성한다.
 */
function createMultiSizeIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

const ICNS_CHUNK_TYPES = {
  16: 'icp4',
  32: 'icp5',
  64: 'icp6',
  128: 'ic07',
  256: 'ic08',
  512: 'ic09',
  1024: 'ic10'
};

/**
 * PNG 청크 기반 macOS 표준 ICNS 아이콘 파일을 생성한다.
 */
function createMultiSizeIcns(entries) {
  const chunks = [];
  let totalLength = 8;

  for (const { size, png } of entries) {
    const osType = ICNS_CHUNK_TYPES[size];
    if (!osType) continue;
    const chunkLen = 8 + png.length;
    const chunkHeader = Buffer.alloc(8);
    chunkHeader.write(osType, 0, 4, 'ascii');
    chunkHeader.writeUInt32BE(chunkLen, 4);
    chunks.push(chunkHeader, png);
    totalLength += chunkLen;
  }

  const fileHeader = Buffer.alloc(8);
  fileHeader.write('icns', 0, 4, 'ascii');
  fileHeader.writeUInt32BE(totalLength, 4);

  return Buffer.concat([fileHeader, ...chunks]);
}

// 5x7 비트맵 폰트 (스플래시 BMP 텍스트 렌더링용)
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

function createSplashBmp(width = 440, height = 240) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowStride * height;
  const fileSize = 54 + pixelDataSize;
  const buf = Buffer.alloc(fileSize);

  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);

  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelDataSize, 34);

  const setPixel = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const bmpY = height - 1 - y;
    const offset = 54 + bmpY * rowStride + x * 3;
    buf[offset] = b;
    buf[offset + 1] = g;
    buf[offset + 2] = r;
  };

  const fillRect = (x0, y0, w, h, r, g, b) => {
    for (let y = y0; y < y0 + h; y += 1) {
      for (let x = x0; x < x0 + w; x += 1) {
        setPixel(x, y, r, g, b);
      }
    }
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const t = (x * 0.4 + y * 0.6) / (width * 0.4 + height * 0.6);
      const r = Math.round(15 + t * 15);
      const g = Math.round(23 + t * 18);
      const b = Math.round(42 + t * 24);
      setPixel(x, y, r, g, b);
    }
  }
  fillRect(0, 0, width, 1, 51, 65, 85);
  fillRect(0, height - 1, width, 1, 51, 65, 85);
  fillRect(0, 0, 1, height, 51, 65, 85);
  fillRect(width - 1, 0, 1, height, 51, 65, 85);
  fillRect(1, 1, width - 2, 3, 59, 130, 246);

  // 상단 중앙에 실제 아이콘 심볼 합성 (56x56)
  const iconDim = 56;
  const iconX0 = Math.floor((width - iconDim) / 2);
  const iconY0 = 28;
  for (let y = 0; y < iconDim; y += 1) {
    for (let x = 0; x < iconDim; x += 1) {
      const [ir, ig, ib, ia] = sampleIconColor((x + 0.5) / iconDim, (y + 0.5) / iconDim);
      if (ia > 0) {
        setPixel(iconX0 + x, iconY0 + y, ir, ig, ib);
      }
    }
  }

  const drawTextCentered = (text, centerY, scale, r, g, b) => {
    const chars = text.toUpperCase().split('');
    const charW = 5 * scale;
    const gap = 2 * scale;
    const totalW = chars.length * charW + Math.max(0, chars.length - 1) * gap;
    let startX = Math.floor((width - totalW) / 2);
    const startY = Math.floor(centerY - (7 * scale) / 2);

    for (const ch of chars) {
      const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
      for (let row = 0; row < 7; row += 1) {
        for (let col = 0; col < 5; col += 1) {
          if (glyph[row][col] === '1') {
            fillRect(startX + col * scale, startY + row * scale, scale, scale, r, g, b);
          }
        }
      }
      startX += charW + gap;
    }
  };

  drawTextCentered('MARKDOWN SHELF', 118, 3, 241, 245, 249);
  drawTextCentered('STARTING...', 160, 2, 148, 163, 184);

  const barW = 240;
  const barX = Math.floor((width - barW) / 2);
  const barY = 192;
  fillRect(barX, barY, barW, 5, 30, 41, 59);
  fillRect(barX, barY, 96, 5, 59, 130, 246);

  return buf;
}

const iconIcoPath = resolve(process.cwd(), 'build', 'icon.ico');
const iconIcnsPath = resolve(process.cwd(), 'build', 'icon.icns');
const iconPngPath = resolve(process.cwd(), 'build', 'icon.png');
const splashPath = resolve(process.cwd(), 'build', 'splash.bmp');
mkdirSync(dirname(iconIcoPath), { recursive: true });

const pngBySize = new Map();
for (const size of [16, 32, 48, 64, 128, 256, 512]) {
  pngBySize.set(size, renderIconPng(size, 4));
}
pngBySize.set(1024, renderIconPng(1024, 2));

const icoEntries = [16, 32, 48, 256].map((size) => ({ size, png: pngBySize.get(size) }));
const icnsEntries = [16, 32, 64, 128, 256, 512, 1024].map((size) => ({
  size,
  png: pngBySize.get(size)
}));

const icoBuffer = createMultiSizeIco(icoEntries);
const icnsBuffer = createMultiSizeIcns(icnsEntries);
const png512 = pngBySize.get(512);

writeFileSync(iconIcoPath, icoBuffer);
writeFileSync(iconIcnsPath, icnsBuffer);
writeFileSync(iconPngPath, png512);
console.log(`Generated multi-size ICO: ${iconIcoPath} (${icoBuffer.length} bytes)`);
console.log(`Generated multi-size ICNS: ${iconIcnsPath} (${icnsBuffer.length} bytes)`);
console.log(`Generated PNG icon (512x512): ${iconPngPath} (${png512.length} bytes)`);

const splashBuffer = createSplashBmp();
writeFileSync(splashPath, splashBuffer);
console.log(`Generated splash: ${splashPath} (${splashBuffer.length} bytes)`);
