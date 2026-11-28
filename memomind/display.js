export const WIDTH = 600,
  HEIGHT = 350;
const graphemes = text =>
  typeof Intl.Segmenter === 'function'
    ? [
        ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
          text,
        ),
      ].map(s => s.segment)
    : Array.from(text);
export function linesFor(text, measure, width = 540) {
  const lines = [];
  for (const paragraph of String(text ?? '').split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const joined = line ? line + ' ' + word : word;
      if (measure(joined) <= width) {
        line = joined;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      for (const char of graphemes(word)) {
        if (line && measure(line + char) > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}
export function pagesFor(canvas, card, answer = false) {
  const ctx = canvas.getContext('2d');
  ctx.font = '26px sans-serif';
  const lines = linesFor(
    answer ? card.answer : card.text,
    t => ctx.measureText(t).width,
  );
  const pages = [];
  for (let i = 0; i < lines.length; i += 5) pages.push(lines.slice(i, i + 5));
  return pages;
}
function textLine(ctx, line, y, size = 26) {
  const rtl = /[\u0600-\u08ff]/.test(line);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.font = `${size}px sans-serif`;
  ctx.fillText(line, rtl ? 570 : 30, y, 540);
}
export function drawCard(canvas, card, pages, index, footer) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#fff';
  const title = linesFor(
    card.title,
    t => {
      ctx.font = '23px sans-serif';
      return ctx.measureText(t).width;
    },
    540,
  )[0];
  textLine(ctx, title, 47, 23);
  ctx.fillStyle = '#777';
  ctx.fillRect(30, 65, 540, 1);
  ctx.fillStyle = '#fff';
  (pages[index] ?? pages[0]).forEach((line, i) =>
    textLine(ctx, line, 109 + i * 38),
  );
  ctx.fillStyle = '#aaa';
  textLine(
    ctx,
    footer ??
      `${String(card.module).toUpperCase()} · ${index + 1}/${pages.length}`,
    325,
    17,
  );
}
export function grayTiles(canvas) {
  const rgba = canvas.getContext('2d').getImageData(0, 0, WIDTH, HEIGHT).data,
    tiles = [];
  for (let y = 0; y < HEIGHT; y += 175) {
    const height = Math.min(175, HEIGHT - y),
      bytes = new Uint8Array((WIDTH * height) / 2);
    for (let i = 0; i < bytes.length; i++) {
      const p = (y * WIDTH + i * 2) * 4;
      const a = Math.round((rgba[p] + rgba[p + 1] + rgba[p + 2]) / 51);
      const b = Math.round((rgba[p + 4] + rgba[p + 5] + rgba[p + 6]) / 51);
      bytes[i] = (a << 4) | b;
    }
    tiles.push({ x: 0, y, width: WIDTH, height, stride: WIDTH / 2, bytes });
  }
  return tiles;
}
// One LZ4 literal sequence per tile, below the documented message bound.
export function literalLz4(bytes) {
  if (bytes.length < 15) return Uint8Array.from([bytes.length << 4, ...bytes]);
  const extra = Math.floor((bytes.length - 15) / 255) + 1;
  const out = new Uint8Array(1 + extra + bytes.length);
  out[0] = 0xf0;
  let left = bytes.length - 15,
    p = 1;
  while (left >= 255) {
    out[p++] = 255;
    left -= 255;
  }
  out[p++] = left;
  out.set(bytes, p);
  return out;
}
export function base64(bytes) {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}
