import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { SampleMarketDataProvider } from "../src/providers/market/sample.adapter";
import { buildCrossAssetBrief, buildCrossAssetHighlights } from "../src/services/cross-asset-brief";

describe("cross-asset brief helpers", () => {
  it("builds a reusable cross-asset narrative and ranked highlights", async () => {
    const report = buildStandardJson(await new SampleMarketDataProvider().getCloseReport("2026-05-06"));

    const brief = buildCrossAssetBrief(report);
    const highlights = buildCrossAssetHighlights(report, 2);

    expect(brief).toContain("跨资产方面");
    expect(brief).toContain("商品端");
    expect(brief).toContain("加密资产端");
    expect(highlights).toHaveLength(2);
    expect(highlights[0]?.symbol).toBe("IBIT");
  });
});
