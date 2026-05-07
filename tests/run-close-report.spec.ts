import { describe, expect, it } from "vitest";

import { shouldRunCloseReport } from "../src/app/scheduler";

describe("shouldRunCloseReport", () => {
  it("returns false before the grace window", () => {
    const result = shouldRunCloseReport({
      now: new Date("2026-05-06T19:05:00Z"),
      timeZone: "America/New_York",
      graceMinutes: 20
    });

    expect(result.shouldRun).toBe(false);
  });
});
