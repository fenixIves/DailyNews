import { describe, expect, it, vi } from "vitest";

import type { StandardMarketReport } from "../src/domain/market-report";
import type { MarketDataProvider } from "../src/domain/provider";
import {
  FallbackMarketDataProvider,
  isPolygonSameDayPlanRestriction
} from "../src/providers/market/fallback.adapter";

const sampleReport: StandardMarketReport = {
  tradeDate: "2026-05-06",
  asOfEt: "2026-05-06 16:15:58 US/Eastern",
  indices: {
    sp500: { label: "S&P 500", symbol: "SPY", close: 523.69, change: 4.17, changePct: 0.8 },
    nasdaq: { label: "Nasdaq", symbol: "QQQ", close: 442.18, change: 5.77, changePct: 1.32 },
    dow: { label: "Dow", symbol: "DIA", close: 392.8, change: 0.96, changePct: 0.25 },
    russell2000: { label: "Russell 2000", symbol: "IWM", close: 208.51, change: 2.92, changePct: 1.42 },
    vix: { label: "VIX", symbol: "VIXY", close: 13.84, change: -0.71, changePct: -4.88 }
  },
  totalEquityVolume: 1000,
  sectorEtfs: [
    { ticker: "XLC", name: "Communication Services", close: 98.53, changePct: 0.64, rank: 1 },
    { ticker: "XLY", name: "Consumer Discretionary", close: 188.27, changePct: 1.13, rank: 2 },
    { ticker: "XLP", name: "Consumer Staples", close: 79.65, changePct: -0.08, rank: 3 },
    { ticker: "XLE", name: "Energy", close: 92.7, changePct: -0.66, rank: 4 },
    { ticker: "XLF", name: "Financials", close: 46.82, changePct: 0.92, rank: 5 },
    { ticker: "XLV", name: "Health Care", close: 145.22, changePct: 0.42, rank: 6 },
    { ticker: "XLI", name: "Industrials", close: 129.76, changePct: 0.71, rank: 7 },
    { ticker: "XLB", name: "Materials", close: 91.11, changePct: 0.28, rank: 8 },
    { ticker: "XLRE", name: "Real Estate", close: 39.82, changePct: -0.91, rank: 9 },
    { ticker: "XLK", name: "Technology", close: 229.41, changePct: 1.84, rank: 10 },
    { ticker: "XLU", name: "Utilities", close: 71.04, changePct: -0.37, rank: 11 }
  ],
  breadth: {
    advancers: 7,
    decliners: 4,
    unchanged: 0,
    advanceDeclineRatio: 1.75,
    upVolume: 700,
    downVolume: 300
  },
  movers: {
    topGainers: [],
    topLosers: [],
    mostActive: []
  },
  signals: {
    leadingSector: "Technology",
    laggingSector: "Real Estate",
    marketStyle: "mixed",
    leadership: ["Technology"],
    weakness: ["Real Estate"]
  },
  drivers: []
};

function createProvider(
  name: string,
  implementation: (dateEt: string) => Promise<StandardMarketReport>
): MarketDataProvider {
  return {
    name,
    getCloseReport: implementation
  };
}

describe("FallbackMarketDataProvider", () => {
  it("falls back from polygon to alpha on the same-day plan restriction", async () => {
    const primary = createProvider("polygon", async () => {
      throw new Error(
        'Massive request failed with 403 at https://api.polygon.io. {"status":"NOT_AUTHORIZED","message":"Attempted to request today\'s data before end of day. Please upgrade your plan"}'
      );
    });
    const secondary = createProvider("alpha-vantage", vi.fn(async () => sampleReport));
    const provider = new FallbackMarketDataProvider(
      primary,
      secondary,
      isPolygonSameDayPlanRestriction
    );

    const report = await provider.getCloseReport("2026-05-06");

    expect(report.tradeDate).toBe("2026-05-06");
    expect(secondary.getCloseReport).toHaveBeenCalledWith("2026-05-06");
  });

  it("does not swallow unrelated polygon errors", async () => {
    const primary = createProvider("polygon", async () => {
      throw new Error("Massive request failed with 500 at https://api.polygon.io.");
    });
    const secondary = createProvider("alpha-vantage", vi.fn(async () => sampleReport));
    const provider = new FallbackMarketDataProvider(
      primary,
      secondary,
      isPolygonSameDayPlanRestriction
    );

    await expect(provider.getCloseReport("2026-05-06")).rejects.toThrow(
      "Massive request failed with 500"
    );
    expect(secondary.getCloseReport).not.toHaveBeenCalled();
  });
});
