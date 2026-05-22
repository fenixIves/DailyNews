import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { AlphaVantageMarketDataProvider } from "../src/providers/market/alpha-vantage.adapter";
import { buildMarketStructureHints } from "../src/services/market-structure-hints";

const dailyCloses: Record<string, { close: number; prevClose: number; volume: number }> = {
  SPY: { close: 523.69, prevClose: 519.52, volume: 81234000 },
  QQQ: { close: 442.18, prevClose: 436.41, volume: 49823000 },
  DIA: { close: 392.8, prevClose: 391.84, volume: 6214000 },
  IWM: { close: 208.51, prevClose: 205.59, volume: 33501000 },
  VIXY: { close: 27.05, prevClose: 26.85, volume: 4012000 },
  AAPL: { close: 189.84, prevClose: 187.73, volume: 58600000 },
  MSFT: { close: 421.56, prevClose: 416.73, volume: 21400000 },
  NVDA: { close: 905.11, prevClose: 876.99, volume: 63200000 },
  AMZN: { close: 182.74, prevClose: 180.85, volume: 36200000 },
  GOOGL: { close: 167.42, prevClose: 166.15, volume: 27100000 },
  META: { close: 489.38, prevClose: 481.94, volume: 19800000 },
  TSLA: { close: 174.37, prevClose: 169.75, volume: 119400000 },
  GLD: { close: 214.63, prevClose: 213.21, volume: 9250000 },
  SLV: { close: 27.84, prevClose: 27.53, volume: 11320000 },
  USO: { close: 79.12, prevClose: 79.7, volume: 8640000 },
  IBIT: { close: 41.22, prevClose: 39.08, volume: 45200000 },
  ETHA: { close: 23.48, prevClose: 22.46, volume: 23800000 },
  XLC: { close: 98.53, prevClose: 97.9, volume: 5123000 },
  XLY: { close: 188.27, prevClose: 186.17, volume: 6451000 },
  XLP: { close: 79.65, prevClose: 79.71, volume: 4210000 },
  XLE: { close: 92.7, prevClose: 93.32, volume: 5982200 },
  XLF: { close: 46.82, prevClose: 46.39, volume: 7124300 },
  XLV: { close: 145.22, prevClose: 144.61, volume: 4873000 },
  XLI: { close: 129.76, prevClose: 128.85, volume: 4627000 },
  XLB: { close: 91.11, prevClose: 90.86, volume: 2876000 },
  XLRE: { close: 39.82, prevClose: 40.19, volume: 2511000 },
  XLK: { close: 229.41, prevClose: 225.26, volume: 7345000 },
  XLU: { close: 71.04, prevClose: 71.3, volume: 3198000 }
};

function buildDailyResponse(symbol: string) {
  const point = dailyCloses[symbol];

  return {
    "Time Series (Daily)": {
      "2026-05-08": {
        "4. close": String(point.close),
        "5. volume": String(point.volume)
      },
      "2026-05-07": {
        "4. close": String(point.prevClose),
        "5. volume": String(Math.round(point.volume * 0.9))
      }
    }
  };
}

const moversResponse = {
  last_updated: "2026-05-08 16:15:59 US/Eastern",
  top_gainers: [],
  top_losers: [],
  most_actively_traded: []
};

describe("buildMarketStructureHints", () => {
  it("warns that proxy series must not be described as official cash indices or spot VIX", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const fn = url.searchParams.get("function");
      const symbol = url.searchParams.get("symbol");

      if (fn === "TOP_GAINERS_LOSERS") {
        return new Response(JSON.stringify(moversResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      if (fn === "TIME_SERIES_DAILY" && symbol && symbol in dailyCloses) {
        return new Response(JSON.stringify(buildDailyResponse(symbol)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      throw new Error(`Unexpected Alpha Vantage request: ${String(input)}`);
    };

    const report = buildStandardJson(
      await new AlphaVantageMarketDataProvider("demo", undefined, fetchMock, 0).getCloseReport(
        "2026-05-08"
      )
    );
    const hints = buildMarketStructureHints(report);

    expect(report.indices.vix.symbol).toBe("VIXY");
    expect(report.indices.vix.label).toContain("proxy");
    expect(hints.indexProxyNote).toContain("ETF proxies");
    expect(hints.volatilitySeriesNote).toContain("Never call it 'VIX'");
  });
});
