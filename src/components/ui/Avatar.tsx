import { cn } from "@/lib/cn";

/** The creator's photo, or the initials on amber when there is none. */
export function Avatar({ src, name, size = 40, className }: { src?: string; name?: string; size?: number; className?: string }) {
  const initials =
    (name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return src ? (
    <img src={src} alt={name ? `Foto de ${name}` : "Sua foto"} width={size} height={size} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full bg-tally font-semibold text-tally-ink", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials}
    </span>
  );
}

/** Reads an image chosen by the person and cuts a 256 px square JPEG from its center. */
export async function readAvatar(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Use uma imagem PNG, JPG ou WEBP.");
  if (file.size > 30 * 1024 * 1024) throw new Error("A imagem passa de 30 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível abrir esta imagem.");
  }
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a foto.");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}
