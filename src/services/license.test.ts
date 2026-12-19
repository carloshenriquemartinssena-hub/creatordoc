import { afterEach, describe, expect, it } from "vitest";
import {
  license,
  msUntil,
  setLicenseTransport,
  trialLeft,
  type LicenseStatus,
} from "./license";

const H = 3_600_000;
const D = 24 * H;

describe("trial time left", () => {
  it("reads in days, then hours, then minutes", () => {
    expect(trialLeft(15 * D, 0)).toMatchObject({
      label: "15 dias",
      days: 15,
      soon: false,
    });
    expect(trialLeft(11 * D + 5 * H, 0).label).toBe("12 dias");
    expect(trialLeft(3 * D, 0)).toMatchObject({ label: "3 dias", soon: true });
    expect(trialLeft(D + 4 * H, 0).label).toBe("1 dia e 4 h");
    expect(trialLeft(D, 0).label).toBe("1 dia");
    expect(trialLeft(5 * H + 59 * 60_000, 0).label).toBe("5 h");
    expect(trialLeft(17 * 60_000 + 1, 0).label).toBe("18 min");
    expect(trialLeft(1, 0).label).toBe("1 min");
    expect(trialLeft(0, 10).ms).toBe(0);
  });

  it("times the exact end, within what a browser timer can wait", () => {
    expect(msUntil(1000, 400)).toBe(600);
    expect(msUntil(1000, 1000)).toBeNull();
    expect(msUntil(40 * D, 0)).toBe(2 ** 31 - 1);
  });
});

describe("license transport", () => {
  afterEach(() => setLicenseTransport(null));

  it("has no license in the browser preview", async () => {
    expect(await license.status()).toBeNull();
    await expect(license.activate("IMX1.x.y")).rejects.toThrow(/Windows/);
  });

  it("passes the Store recheck through", async () => {
    const calls: (boolean | undefined)[] = [];
    const s = { state: "licensed" } as LicenseStatus;
    setLicenseTransport({
      status: async (r) => (calls.push(r), s),
      activate: async () => s,
      openStore: async () => {},
    });
    await license.status();
    await license.status(true);
    expect(calls).toEqual([undefined, true]);
  });
});
