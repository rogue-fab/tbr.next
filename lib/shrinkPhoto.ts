/** Phone photos are often too big to upload. Redrawing one also drops hidden data such as where it was taken. */
const LONGEST = 2400;
const MAX_BYTES = 4_000_000;

export async function shrinkPhoto(file: File): Promise<File> {
  // Read it all first: a photo that lives in the cloud can fail here, and that needs different advice.
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { bytes = new Uint8Array(); }
  if (!bytes.length) throw new Error("Your phone didn't hand over that photo. If it's stored in the cloud, open it in your gallery first, then choose it again.");

  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const blob = new Blob([bytes], { type: jpeg ? "image/jpeg" : file.type });
  const name = (file.name || "photo").replace(/\.\w+$/, "") + ".jpg";

  // Phones run out of memory on big photos, so try the usual way, then a lighter one.
  for (const draw of [drawWithImage, drawWithBitmap]) {
    try {
      const small = await toJpeg(await draw(blob));
      if (small) return new File([small], name, { type: "image/jpeg" });
    } catch { /* try the next way */ }
  }
  // Last resort: send the original with its hidden data removed.
  const clean = jpeg ? stripJpeg(bytes) : null;
  if (clean && clean.length < MAX_BYTES) return new File([clean], name, { type: "image/jpeg" });

  if (String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp") throw new Error("That photo is in a format (HEIC) your browser can't open. Take a screenshot of it and send that.");
  throw new Error("We couldn't read that photo. Take a screenshot of it and send that.");
}

function canvas(w: number, h: number, source: CanvasImageSource): HTMLCanvasElement {
  const k = Math.min(1, LONGEST / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const x = c.getContext("2d");
  if (!x || !c.width) throw new Error("no canvas");
  x.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

async function drawWithImage(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    return canvas(img.naturalWidth, img.naturalHeight, img);
  } finally { URL.revokeObjectURL(url); }
}

async function drawWithBitmap(blob: Blob) {
  const b = await createImageBitmap(blob, { resizeWidth: LONGEST, resizeQuality: "medium" });
  try { return canvas(b.width, b.height, b); } finally { b.close(); }
}

async function toJpeg(c: HTMLCanvasElement): Promise<Blob | null> {
  for (const q of [0.88, 0.75, 0.6]) {
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
    if (b && b.size < MAX_BYTES) return b;
  }
  return null;
}

/** Drops every block of hidden data (location, camera, notes) but keeps the colors and which way is up. */
export function stripJpeg(b: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [];
  let turn = 1;
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) {
      // Stop at the end marker: some phones add more data after the picture.
      let end = i + 2;
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] === 0xd9)) end++;
      if (end + 1 >= b.length) return null;
      const exif = new Uint8Array([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);
      const parts = [b.subarray(0, 2), exif, ...keep, b.subarray(i, end + 2)];
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) { out.set(p, at); at += p.length; }
      return out;
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    if (m === 0xe1) turn = orientation(seg) ?? turn;
    const hidden = (m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee) || m === 0xfe || (m === 0xe2 && String.fromCharCode(...seg.subarray(4, 15)) !== "ICC_PROFILE");
    if (!hidden) keep.push(seg);
    i += 2 + len;
  }
  return null;
}

function orientation(s: Uint8Array): number | null {
  if (String.fromCharCode(...s.subarray(4, 8)) !== "Exif" || s.length < 20) return null;
  const v = new DataView(s.buffer, s.byteOffset + 10, s.length - 10);
  try {
    const le = v.getUint16(0) === 0x4949;
    const at = v.getUint32(4, le);
    for (let n = v.getUint16(at, le), k = 0; k < n; k++) {
      const e = at + 2 + k * 12;
      if (v.getUint16(e, le) === 0x0112) { const o = v.getUint16(e + 8, le); return o >= 1 && o <= 8 ? o : null; }
    }
  } catch { /* damaged: treat as upright */ }
  return null;
}
