import { measurePixels } from "@/services/preflight/cover";
import type { NewCover } from "@/services/repos/preflight";

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_BYTES = 50 * 1024 * 1024;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Não foi possível analisar a imagem neste computador.");
  return { c, ctx };
}

/**
 * Reads a cover chosen by the person, on this computer. Measures a reduced
 * copy and keeps a small JPEG preview; the original file is only read, never
 * changed or copied.
 */
export async function readCover(file: File): Promise<NewCover> {
  if (!TYPES.includes(file.type)) throw new Error("Use uma imagem PNG, JPG, WEBP ou GIF.");
  if (file.size > MAX_BYTES) throw new Error("A imagem passa de 50 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível abrir esta imagem. O arquivo pode estar danificado.");
  }
  try {
    const { width, height } = bitmap;
    if (width < 16 || height < 16) throw new Error("A imagem é pequena demais para analisar.");
    const ms = Math.min(1, 320 / width);
    const mw = Math.max(1, Math.round(width * ms));
    const mh = Math.max(1, Math.round(height * ms));
    const m = canvas(mw, mh);
    m.ctx.drawImage(bitmap, 0, 0, mw, mh);
    const metrics = measurePixels(m.ctx.getImageData(0, 0, mw, mh).data, mw, mh);

    const ps = Math.min(1, 480 / Math.max(width, height));
    const p = canvas(Math.max(1, Math.round(width * ps)), Math.max(1, Math.round(height * ps)));
    p.ctx.fillStyle = "#000";
    p.ctx.fillRect(0, 0, p.c.width, p.c.height);
    p.ctx.drawImage(bitmap, 0, 0, p.c.width, p.c.height);
    const preview = p.c.toDataURL("image/jpeg", 0.82);
    return { fileName: file.name, width, height, bytes: file.size, preview, metrics };
  } finally {
    bitmap.close();
  }
}
