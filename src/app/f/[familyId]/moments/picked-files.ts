// Photos picked on the calendar page, handed to the "new moment" page so the
// person does not have to pick them twice. Lives only in browser memory.

let picked: File[] | null = null;

export function setPickedFiles(files: File[]) {
  picked = files;
}

export function takePickedFiles(): File[] {
  const files = picked ?? [];
  picked = null;
  return files;
}
