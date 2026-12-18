import { describe, expect, it } from "vitest";
import { formatDuration, parseDateInput, parseDurationInput, parseTimeInput } from "./parse";

describe("date and time input", () => {
  const today = "2026-12-17";
  it("understands words, offsets and Brazilian day/month order", () => {
    expect(parseDateInput("Hoje", today)).toBe("2026-12-17");
    expect(parseDateInput("amanhã", today)).toBe("2026-12-18");
    expect(parseDateInput("ontem", today)).toBe("2026-12-16");
    expect(parseDateInput("+15", today)).toBe("2027-01-01");
    expect(parseDateInput("20/12", today)).toBe("2026-12-20");
    expect(parseDateInput("5/1/27", today)).toBe("2027-01-05");
    expect(parseDateInput("05.01.2027", today)).toBe("2027-01-05");
    expect(parseDateInput("2027-01-05", today)).toBe("2027-01-05");
    expect(parseDateInput("31/02", today)).toBeNull();
    expect(parseDateInput("13/13", today)).toBeNull();
    expect(parseDateInput("depois", today)).toBeNull();
  });
  it("parses loose times", () => {
    expect(parseTimeInput("9")).toBe(540);
    expect(parseTimeInput("930")).toBe(570);
    expect(parseTimeInput("09:30")).toBe(570);
    expect(parseTimeInput("9h")).toBe(540);
    expect(parseTimeInput("18h05")).toBe(1085);
    expect(parseTimeInput("24:00")).toBeNull();
    expect(parseTimeInput("9:7")).toBeNull();
    expect(parseTimeInput("")).toBeNull();
  });
});

describe("parseDurationInput", () => {
  it.each([
    ["90", 90],
    ["90s", 90],
    ["1:30", 90],
    ["01:02:03", 3723],
    ["2 min", 120],
    ["2min30", 150],
    ["1h", 3600],
    ["1h20", 4800],
    ["1h20m", 4800],
  ])("%s → %d", (text, secs) => expect(parseDurationInput(text)).toBe(secs));

  it.each(["", "abc", "1:75", "0", "0:00"])("rejects %j", (text) => expect(parseDurationInput(text)).toBeNull());

  it("formats back", () => {
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(3725)).toBe("1:02:05");
  });
});
