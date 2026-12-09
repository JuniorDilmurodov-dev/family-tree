export const PHOTO_BUCKET = "family-media";

/** The small thumbnail stored next to every photo. */
export function thumbKey(storageKey: string) {
  return storageKey.replace(/\.(webp|jpe?g)$/, "_t.$1");
}
