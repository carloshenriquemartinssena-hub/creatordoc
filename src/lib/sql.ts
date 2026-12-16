/** Escapes a user search term for `LIKE ? ESCAPE '\'`. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(", ");
}
