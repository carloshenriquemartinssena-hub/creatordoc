import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { SqlJsDriver } from "./sqljs";

// Browser preview driver: persists the SQLite image in IndexedDB so data
// survives reloads while developing the UI outside the desktop shell.
const DB_NAME = "creatordoc-preview";
const STORE = "files";
const KEY = "creatordoc.sqlite3";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function load(): Promise<Uint8Array | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result as Uint8Array | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function save(bytes: Uint8Array): Promise<void> {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(bytes, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function openBrowserDriver(): Promise<SqlJsDriver> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const data = await load();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const driver = await SqlJsDriver.open(SQL, "browser", data, (db) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const bytes = db.export();
      // sql.js resets connection pragmas on export().
      db.exec("PRAGMA foreign_keys = ON;");
      void save(bytes);
    }, 150);
  });
  return driver;
}
