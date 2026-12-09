// Shrinks photos in the browser before upload, so the free storage lasts:
// a portrait of up to 1000 px (about 100-300 KB) plus a 200 px thumbnail
// for the tree (about 10 KB).

export type CompressedPhoto = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  ext: "webp" | "jpg";
  mime: "image/webp" | "image/jpeg";
};

const FULL_SIDE = 1000;
const THUMB_SIDE = 200;
const MAX_BYTES = 300 * 1024;

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

function draw(img: ImageBitmap | HTMLImageElement, maxSide: number, square: boolean) {
  const w = img.width;
  const h = img.height;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  if (square) {
    // Centre crop for the round tree picture (faces are usually near the top).
    const side = Math.min(w, h);
    const sx = (w - side) / 2;
    const sy = h > w ? (h - side) * 0.25 : 0;
    const out = Math.min(maxSide, side);
    canvas.width = canvas.height = out;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
  } else {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * `maxSide` / `maxBytes` default to portrait sizes; moment photos use a bit
 * more width (1280 px) with the same byte budget.
 */
export async function compressPhoto(
  file: File,
  { maxSide = FULL_SIDE, maxBytes = MAX_BYTES }: { maxSide?: number; maxBytes?: number } = {},
): Promise<CompressedPhoto> {
  const img = await decode(file);
  const fullCanvas = draw(img, maxSide, false);
  const thumbCanvas = draw(img, THUMB_SIDE, true);
  if ("close" in img) img.close();

  // Safari cannot make WebP; it falls back to PNG, so use JPEG there.
  const probe = await toBlob(thumbCanvas, "image/webp", 0.8);
  const mime = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
  const ext = mime === "image/webp" ? "webp" : "jpg";

  let full: Blob | null = null;
  for (const q of [0.82, 0.72, 0.6, 0.5]) {
    full = await toBlob(fullCanvas, mime, q);
    if (full && full.size <= maxBytes) break;
  }
  const thumb = mime === "image/webp" ? probe : await toBlob(thumbCanvas, mime, 0.8);
  if (!full || !thumb) throw new Error("compress failed");
  return { full, thumb, width: fullCanvas.width, height: fullCanvas.height, ext, mime };
}
