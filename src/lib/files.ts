/**
 * The name of a stored file path. On the phone a file is kept as its content
 * address with the name after "#" (src-tauri/src/media): `content://…/42#Meu%20vídeo.mp4`.
 */
export function fileNameOf(path: string): string {
  if (path.startsWith("content://")) {
    const hash = path.indexOf("#");
    if (hash < 0) return "Arquivo do celular";
    try {
      return decodeURIComponent(path.slice(hash + 1)) || "Arquivo do celular";
    } catch {
      return path.slice(hash + 1);
    }
  }
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

/** A file kept on the phone (content address), not a path of the computer. */
export function isPhoneFile(path: string): boolean {
  return path.startsWith("content://");
}
