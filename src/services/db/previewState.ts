/**
 * Whether the browser preview keeps its data between visits. Some embedding
 * contexts (sandboxed frames, private windows) refuse IndexedDB: the preview
 * still opens, in memory, and says so instead of failing to start. Kept apart
 * from `browser.ts` so the shell can read it without loading sql.js.
 */
let persistent = true;

export const browserPersistent = (): boolean => persistent;
export const markBrowserVolatile = (): void => {
  persistent = false;
};
