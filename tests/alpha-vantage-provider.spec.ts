import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { AlphaVantageMarketDataProvider } from "../src/providers/market/alpha-vantage.adapter";
import { assertPublishingReadiness } from "../src/services/qa-validator";

const dailyCloses: Record<string, { close: number; prevClose: number; volume: number }> = {
  SPY: { close: 523.69, prevClose: 519.52, volume: 81234000 },
  QQQ: { close: 442.18, prevClose: 436.41, volume: 49823000 },
  DIA: { close: 392.8, prevClose: 391.84, volume: 6214000 },
  IWM: { close: 208.51, prevClose: 205.59, volume: 33501000 },
  VIXY: { close: 13.84, prevClose: 14.55, volume: 4012000 },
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
      "2026-05-06": {
        "4. close": String(point.close),
        "5. volume": String(point.volume)
      },
      "2026-05-05": {
        "4. close": String(point.prevClose),
        "5. volume": String(Math.round(point.volume * 0.9))
      }
    }
  };
}

const moversResponse = {
  last_updated: "2026-05-06 16:15:59 US/Eastern",
  top_gainers: [
    {
      ticker: "PLTR",
      price: "29.45",
      change_amount: "2.28",
      change_percentage: "8.39%",
      volume: "98700000"
    }
  ],
  top_losers: [
    {
      ticker: "ENPH",
      price: "98.72",
      change_amount: "-6.54",
      change_percentage: "-6.21%",
      volume: "9120000"
    }
  ],
  most_actively_traded: [
    {
      ticker: "TSLA",
      price: "174.37",
      change_amount: "4.62",
      change_percentage: "2.72%",
      volume: "119400000"
    },
    {
      ticker: "NVDA",
      price: "905.11",
      change_amount: "28.12",
      change_percentage: "3.21%",
      volume: "63200000"
    },
    {
      ticker: "AMD",
      price: "164.22",
      change_amount: "-1.87",
      change_percentage: "-1.13%",
      volume: "71100000"
    }
  ]
};

describe("AlphaVantageMarketDataProvider", () => {
  it("maps Alpha Vantage daily data into the standard report shape", async () => {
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

    const provider = new AlphaVantageMarketDataProvider("demo", undefined, fetchMock, 0);
    const report = buildStandardJson(await provider.getCloseReport("2026-05-06"));

    expect(report.tradeDate).toBe("2026-05-06");
    expect(report.asOfEt).toBe("2026-05-06 16:15:59 US/Eastern");
    expect(report.indices.sp500.symbol).toBe("SPY");
    expect(report.indices.vix.symbol).toBe("VIXY");
    expect(report.sectorEtfs).toHaveLength(11);
    expect(report.movers.topGainers[0]?.ticker).toBe("PLTR");
    expect(report.breadth.advancers).toBeGreaterThan(0);

    assertPublishingReadiness(report);
  });

  it("drops stale movers snapshots that do not match the requested trade date", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const fn = url.searchParams.get("function");
      const symbol = url.searchParams.get("symbol");

      if (fn === "TOP_GAINERS_LOSERS") {
        return new Response(
          JSON.stringify({
            ...moversResponse,
            last_updated: "2026-05-05 16:15:59 US/Eastern"
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" }
          }
        );
      }

      if (fn === "TIME_SERIES_DAILY" && symbol && symbol in dailyCloses) {
        return new Response(JSON.stringify(buildDailyResponse(symbol)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      throw new Error(`Unexpected Alpha Vantage request: ${String(input)}`);
    };

    const provider = new AlphaVantageMarketDataProvider("demo", undefined, fetchMock, 0);
    const report = buildStandardJson(await provider.getCloseReport("2026-05-06"));

    expect(report.tradeDate).toBe("2026-05-06");
    expect(report.movers.topGainers).toHaveLength(0);
    expect(report.movers.topLosers).toHaveLength(0);
    expect(report.movers.mostActive).toHaveLength(0);
    expect(report.raw?.moversAvailability).toBe("stale_trade_date");
  });

  it("drops movers snapshots that are earlier than the market close", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const fn = url.searchParams.get("function");
      const symbol = url.searchParams.get("symbol");

      if (fn === "TOP_GAINERS_LOSERS") {
        return new Response(
          JSON.stringify({
            ...moversResponse,
            last_updated: "2026-05-06 15:45:00 US/Eastern"
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" }
          }
        );
      }

      if (fn === "TIME_SERIES_DAILY" && symbol && symbol in dailyCloses) {
        return new Response(JSON.stringify(buildDailyResponse(symbol)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      throw new Error(`Unexpected Alpha Vantage request: ${String(input)}`);
    };

    const provider = new AlphaVantageMarketDataProvider("demo", undefined, fetchMock, 0);
    const report = buildStandardJson(await provider.getCloseReport("2026-05-06"));

    expect(report.tradeDate).toBe("2026-05-06");
    expect(report.movers.topGainers).toHaveLength(0);
    expect(report.movers.topLosers).toHaveLength(0);
    expect(report.movers.mostActive).toHaveLength(0);
    expect(report.raw?.moversAvailability).toBe("pre_close");
  });

  it("requires an exact daily bar for the requested trade date", async () => {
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
        return new Response(
          JSON.stringify({
            "Time Series (Daily)": {
              "2026-05-05": {
                "4. close": String(dailyCloses[symbol].close),
                "5. volume": String(dailyCloses[symbol].volume)
              },
              "2026-05-02": {
                "4. close": String(dailyCloses[symbol].prevClose),
                "5. volume": String(Math.round(dailyCloses[symbol].volume * 0.9))
              }
            }
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" }
          }
        );
      }

      throw new Error(`Unexpected Alpha Vantage request: ${String(input)}`);
    };

    const provider = new AlphaVantageMarketDataProvider("demo", undefined, fetchMock, 0);

    await expect(provider.getCloseReport("2026-05-06")).rejects.toThrow(
      "Alpha Vantage has no exact daily bar for SPY on 2026-05-06"
    );
  });

  it("reuses cached responses for the same trade date instead of hitting the network again", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dailynews-alpha-cache-"));
    let requestCount = 0;

    try {
      const fetchMock: typeof fetch = async (input) => {
        requestCount += 1;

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

      const provider = new AlphaVantageMarketDataProvider("demo", cacheDir, fetchMock, 0);

      const first = await provider.getCloseReport("2026-05-06");
      const afterFirstRun = requestCount;
      const second = await provider.getCloseReport("2026-05-06");

      expect(afterFirstRun).toBe(17);
      expect(requestCount).toBe(17);
      expect(second.tradeDate).toBe(first.tradeDate);
      expect(second.asOfEt).toBe(first.asOfEt);
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
});
