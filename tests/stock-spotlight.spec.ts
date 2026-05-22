import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { SampleMarketDataProvider } from "../src/providers/market/sample.adapter";
import { buildSpotlightStocks } from "../src/services/stock-spotlight";

describe("buildSpotlightStocks", () => {
  it("focuses on large-cap and market-bellwether names", async () => {
    const report = buildStandardJson(await new SampleMarketDataProvider().getCloseReport("2026-05-06"));

    report.drivers.push({
      category: "stock",
      title: "NVIDIA stock jumps after AI server demand outlook improves",
      source: "Nasdaq",
      url: "https://www.nasdaq.com/articles/nvidia-stock-ai-demand",
      publishedAtEt: "2026-05-06 15:20:00 US/Eastern",
      note: "关联：NVDA / AI/半导体 / Technology"
    });

    const spotlight = buildSpotlightStocks(report, 3);

    expect(spotlight).toHaveLength(3);
    expect(spotlight[0]?.ticker).toBe("NVDA");
    expect(spotlight.map((item) => item.ticker)).toContain("NVDA");
    expect(spotlight.map((item) => item.ticker)).toContain("AMD");
    expect(spotlight.map((item) => item.ticker)).not.toContain("PLTR");
    expect(spotlight.map((item) => item.ticker)).not.toContain("SMCI");
    expect(spotlight.find((item) => item.ticker === "NVDA")?.newsTitles[0]).toContain("NVIDIA");
  });
});
