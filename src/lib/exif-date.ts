// Finds the day a photo was taken, from its EXIF data, in the browser.
// Works for JPEG and for HEIC/WebP files that carry an EXIF block.
// Returns "YYYY-MM-DD" or null.

const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2})/;

function validDay(s: string | null): string | null {
  const m = s && EXIF_DATE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1800 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Reads the TIFF structure that starts at `start` and returns the best date tag. */
function readTiff(view: DataView, start: number): string | null {
  if (start + 8 > view.byteLength) return null;
  const order = view.getUint16(start);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return null;
  const u16 = (o: number) => view.getUint16(start + o, le);
  const u32 = (o: number) => view.getUint32(start + o, le);
  if (u16(2) !== 42) return null;

  const found: Record<number, string> = {};
  const readIfd = (offset: number, depth: number) => {
    if (depth > 2 || start + offset + 2 > view.byteLength) return;
    const count = u16(offset);
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12;
      if (start + e + 12 > view.byteLength) return;
      const tag = u16(e);
      if (tag === 0x8769) {
        readIfd(u32(e + 8), depth + 1); // Exif sub-IFD
      } else if (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) {
        const len = u32(e + 4);
        const at = start + (len > 4 ? u32(e + 8) : e + 8);
        if (at + 10 > view.byteLength) continue;
        let s = "";
        for (let k = 0; k < Math.min(len, 19); k++) s += String.fromCharCode(view.getUint8(at + k));
        found[tag] = s;
      }
    }
  };
  readIfd(u32(4), 0);
  // Taken > digitized > modified.
  return validDay(found[0x9003] ?? null) ?? validDay(found[0x9004] ?? null) ?? validDay(found[0x0132] ?? null);
}

/** Position of "Exif\0\0" in the bytes, or -1. */
function findExifHeader(bytes: Uint8Array) {
  for (let i = 0; i < bytes.length - 10; i++) {
    if (
      bytes[i] === 0x45 && bytes[i + 1] === 0x78 && bytes[i + 2] === 0x69 && bytes[i + 3] === 0x66 &&
      bytes[i + 4] === 0 && bytes[i + 5] === 0
    ) {
      return i;
    }
  }
  return -1;
}

export async function photoDate(file: File): Promise<string | null> {
  try {
    // EXIF sits near the start of a JPEG; in HEIC it can be anywhere, so read more.
    const isJpeg = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
    const slice = isJpeg ? file.slice(0, 256 * 1024) : file.slice(0, Math.min(file.size, 16 * 1024 * 1024));
    const buf = await slice.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    const at = findExifHeader(bytes);
    if (at >= 0) {
      const d = readTiff(view, at + 6);
      if (d) return d;
    }
    // Last resort: a plain "2024:05:01 12:30:00" string somewhere in the header.
    const text = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 256 * 1024)));
    const m = /((?:18|19|20)\d\d:[01]\d:[0-3]\d) [0-2]\d:[0-5]\d:[0-5]\d/.exec(text);
    return validDay(m?.[1] ?? null);
  } catch {
    return null;
  }
}

/**
 * The day a set of photos was taken: the most common EXIF day, or null when
 * none of them has one.
 */
export async function photosDate(files: File[]): Promise<string | null> {
  const days = (await Promise.all(files.map(photoDate))).filter((d): d is string => Boolean(d));
  if (!days.length) return null;
  const counts = new Map<string, number>();
  for (const d of days) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}
