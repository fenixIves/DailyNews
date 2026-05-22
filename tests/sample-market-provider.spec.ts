import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { SampleMarketDataProvider } from "../src/providers/market/sample.adapter";
import { assertPublishingReadiness } from "../src/services/qa-validator";

describe("SampleMarketDataProvider", () => {
  it("returns a report that passes the publishing readiness checks", async () => {
    const provider = new SampleMarketDataProvider();
    const report = buildStandardJson(await provider.getCloseReport("2026-05-06"));

    expect(report.tradeDate).toBe("2026-05-06");
    expect(report.crossAssets).toHaveLength(5);
    expect(report.mag7).toHaveLength(7);
    expect(report.sectorEtfs).toHaveLength(11);

    assertPublishingReadiness(report);
  });
});
