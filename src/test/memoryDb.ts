import initSqlJs from "sql.js";
import { SqlJsDriver } from "@/services/db/sqljs";
import { createSession, type Session } from "@/services/session";

/** Fresh in-memory database with all migrations and a controllable clock. */
export async function testSession(start = new Date(2026, 11, 16, 10, 0).getTime(), tz = "America/Sao_Paulo") {
  const SQL = await initSqlJs();
  const driver = await SqlJsDriver.open(SQL, "memory");
  let t = start;
  const clock = {
    now: () => t,
    set: (d: Date | number) => {
      t = typeof d === "number" ? d : d.getTime();
    },
    advance: (ms: number) => {
      t += ms;
    },
  };
  const session: Session = await createSession(driver, () => clock.now(), () => tz);
  return { session, driver, clock };
}
