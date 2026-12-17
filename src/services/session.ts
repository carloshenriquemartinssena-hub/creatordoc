import { uuidv7 } from "@/lib/ids";
import { timeZone } from "@/lib/time";
import type { SqlDriver } from "./db/types";

/**
 * Everything a repository needs to read and write: the driver, the id of this
 * installation (stamped on every row it writes, for sync) and a clock that tests
 * can control.
 */
export interface Session {
  driver: SqlDriver;
  deviceId: string;
  now: () => number;
  /** IANA zone the user works in (the calendar's wall clock). */
  tz: () => string;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

function deviceName(): string {
  if (typeof navigator === "undefined") return "Teste";
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "Windows";
  if (/Mac OS/i.test(ua)) return "macOS";
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad/i.test(ua)) return "iOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Dispositivo";
}

/**
 * Reads or creates the identity of this installation. Idempotent and safe to
 * run concurrently: the first writer wins and everyone reads its id back.
 */
export async function createSession(
  driver: SqlDriver,
  now: () => number = Date.now,
  tz: () => string = timeZone,
): Promise<Session> {
  const candidate = uuidv7(now());
  const name = deviceName();
  await driver.batch([
    { sql: "INSERT OR IGNORE INTO sync_metadata (key, value) VALUES ('device_id', ?)", params: [candidate] },
  ]);
  const rows = await driver.select<{ value: string }>("SELECT value FROM sync_metadata WHERE key = 'device_id'");
  const deviceId = rows[0]?.value;
  if (!deviceId) throw new Error("Não foi possível identificar esta instalação.");
  await driver.batch([
    {
      sql: `INSERT INTO sync_devices (id, name, platform, is_current, created_at, last_seen_at)
            VALUES (?, ?, ?, 1, ?, ?)
            ON CONFLICT (id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
      params: [deviceId, name, driver.kind === "tauri" ? name : driver.kind, now(), now()],
    },
  ]);
  return { driver, deviceId, now, tz };
}
