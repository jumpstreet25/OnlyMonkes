/**
 * Web only: the meme card as a small JPEG data URI for an IMAGE: chat message. The phone captures its
 * card with view-shot; a browser can't, so draw the same thing on a canvas — the picture covering a
 * square, the caption on top (white, black halo), the watermark bottom right.
 */
const WATERMARK = "MonkeMeme · @xOnlyMonkes";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("meme image failed to load"));
    img.src = src;
  });
}

/** Pure: caption font size and the lines it wraps to, for a card `size` px wide. */
export function captionLayout(caption: string, size: number, measure: (s: string) => number): { font: number; lines: string[] } {
  const font = Math.max(18, size / 14) * (size / 480);
  const max = size - 24;
  const words = caption.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && measure(next) > max) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return { font, lines: lines.slice(0, 4) };
}

export async function composeMemeJpeg(imageUri: string, caption: string, size = 540): Promise<string> {
  const img = await loadImage(imageUri);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const s = Math.max(size / img.width, size / img.height);
  const w = img.width * s, h = img.height * s;
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  if (caption.trim()) {
    const probe = (f: number) => (t: string) => { ctx.font = `bold ${f}px sans-serif`; return ctx.measureText(t).width; };
    const first = captionLayout(caption, size, probe(Math.max(18, size / 14) * (size / 480)));
    ctx.font = `bold ${first.font}px sans-serif`;
    ctx.lineWidth = Math.max(3, first.font / 6);
    ctx.strokeStyle = "#000";
    ctx.fillStyle = "#fff";
    first.lines.forEach((line, i) => {
      const y = 12 + i * first.font * 1.15;
      ctx.strokeText(line, size / 2, y);
      ctx.fillText(line, size / 2, y);
    });
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  const wm = Math.max(11, size / 44);
  ctx.font = `600 ${wm}px sans-serif`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0,0,0,0.8)";
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.strokeText(WATERMARK, size - 10, size - 8);
  ctx.fillText(WATERMARK, size - 10, size - 8);
  return canvas.toDataURL("image/jpeg", 0.7);
}
