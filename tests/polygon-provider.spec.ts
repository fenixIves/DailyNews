import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { PolygonMarketDataProvider } from "../src/providers/market/polygon.adapter";
import { assertPublishingReadiness } from "../src/services/qa-validator";

const currentDate = "2026-05-06";
const previousDate = "2026-05-05";

const currentBars = [
  { T: "SPY", c: 523.69, v: 81234000 },
  { T: "QQQ", c: 442.18, v: 49823000 },
  { T: "DIA", c: 392.8, v: 6214000 },
  { T: "IWM", c: 208.51, v: 33501000 },
  { T: "VIXY", c: 13.84, v: 4012000 },
  { T: "AAPL", c: 189.84, v: 58600000 },
  { T: "MSFT", c: 421.56, v: 21400000 },
  { T: "NVDA", c: 905.11, v: 63200000 },
  { T: "AMZN", c: 182.74, v: 36200000 },
  { T: "GOOGL", c: 167.42, v: 27100000 },
  { T: "META", c: 489.38, v: 19800000 },
  { T: "TSLA", c: 174.37, v: 119400000 },
  { T: "XLC", c: 98.53, v: 5123000 },
  { T: "XLY", c: 188.27, v: 6451000 },
  { T: "XLP", c: 79.65, v: 4210000 },
  { T: "XLE", c: 92.7, v: 5982200 },
  { T: "XLF", c: 46.82, v: 7124300 },
  { T: "XLV", c: 145.22, v: 4873000 },
  { T: "XLI", c: 129.76, v: 4627000 },
  { T: "XLB", c: 91.11, v: 2876000 },
  { T: "XLRE", c: 39.82, v: 2511000 },
  { T: "XLK", c: 229.41, v: 7345000 },
  { T: "XLU", c: 71.04, v: 3198000 },
  { T: "PLTR", c: 29.45, v: 98700000 },
  { T: "ENPH", c: 98.72, v: 9120000 },
  { T: "AMD", c: 164.22, v: 71100000 }
];

const previousBars = [
  { T: "SPY", c: 519.52, v: 77100000 },
  { T: "QQQ", c: 436.41, v: 48200000 },
  { T: "DIA", c: 391.84, v: 6000000 },
  { T: "IWM", c: 205.59, v: 32200000 },
  { T: "VIXY", c: 14.55, v: 3900000 },
  { T: "AAPL", c: 187.73, v: 56000000 },
  { T: "MSFT", c: 416.73, v: 20800000 },
  { T: "NVDA", c: 876.99, v: 60000000 },
  { T: "AMZN", c: 180.85, v: 35000000 },
  { T: "GOOGL", c: 166.15, v: 26500000 },
  { T: "META", c: 481.94, v: 19200000 },
  { T: "TSLA", c: 169.75, v: 118000000 },
  { T: "XLC", c: 97.9, v: 5000000 },
  { T: "XLY", c: 186.17, v: 6300000 },
  { T: "XLP", c: 79.71, v: 4100000 },
  { T: "XLE", c: 93.32, v: 5800000 },
  { T: "XLF", c: 46.39, v: 6990000 },
  { T: "XLV", c: 144.61, v: 4720000 },
  { T: "XLI", c: 128.85, v: 4550000 },
  { T: "XLB", c: 90.86, v: 2800000 },
  { T: "XLRE", c: 40.19, v: 2460000 },
  { T: "XLK", c: 225.26, v: 7200000 },
  { T: "XLU", c: 71.3, v: 3100000 },
  { T: "PLTR", c: 27.17, v: 95000000 },
  { T: "ENPH", c: 105.26, v: 8800000 },
  { T: "AMD", c: 166.09, v: 70000000 }
];

function buildGroupedResponse(results: Array<{ T: string; c: number; v: number }>) {
  return {
    status: "OK",
    resultsCount: results.length,
    queryCount: results.length,
    results: results.map((item, index) => ({
      ...item,
      o: item.c * 0.99,
      h: item.c * 1.01,
      l: item.c * 0.98,
      t: 1778102400000 + index,
      vw: item.c,
      n: 1000 + index
    }))
  };
}

describe("PolygonMarketDataProvider", () => {
  it("maps Massive grouped daily data into the standard report shape", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const pathname = url.pathname;

      if (pathname.endsWith(`/${currentDate}`)) {
        return new Response(JSON.stringify(buildGroupedResponse(currentBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      if (pathname.endsWith(`/${previousDate}`)) {
        return new Response(JSON.stringify(buildGroupedResponse(previousBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      throw new Error(`Unexpected Massive request: ${String(input)}`);
    };

    const provider = new PolygonMarketDataProvider("demo", undefined, fetchMock, ["https://api.massive.com"]);
    const report = buildStandardJson(await provider.getCloseReport(currentDate));

    expect(report.tradeDate).toBe(currentDate);
    expect(report.asOfEt).toBe(`${currentDate} 16:00:00 US/Eastern`);
    expect(report.indices.sp500.symbol).toBe("SPY");
    expect(report.mag7).toHaveLength(7);
    expect(report.mag7?.[6]?.ticker).toBe("TSLA");
    expect(report.sectorEtfs).toHaveLength(11);
    expect(report.movers.topGainers[0]?.ticker).toBe("PLTR");
    expect(report.movers.topLosers[0]?.ticker).toBe("ENPH");
    expect(report.movers.mostActive[0]?.ticker).toBe("TSLA");

    assertPublishingReadiness(report);
  });

  it("walks backward to find the previous trading day", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const pathname = url.pathname;

      if (pathname.endsWith(`/${currentDate}`)) {
        return new Response(JSON.stringify(buildGroupedResponse(currentBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      if (pathname.endsWith("/2026-05-04")) {
        return new Response(JSON.stringify(buildGroupedResponse(previousBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      return new Response(
        JSON.stringify({
          status: "OK",
          resultsCount: 0,
          queryCount: 0,
          results: []
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    };

    const provider = new PolygonMarketDataProvider("demo", undefined, fetchMock, ["https://api.massive.com"]);
    const report = await provider.getCloseReport(currentDate);

    expect(report.raw?.previousTradeDate).toBe("2026-05-04");
  });

  it("reuses cached grouped daily responses for the same trade date", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dailynews-polygon-cache-"));
    let requestCount = 0;

    try {
      const fetchMock: typeof fetch = async (input) => {
        requestCount += 1;

        const url = new URL(String(input));
        const pathname = url.pathname;

        if (pathname.endsWith(`/${currentDate}`)) {
          return new Response(JSON.stringify(buildGroupedResponse(currentBars)), {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        }

        if (pathname.endsWith(`/${previousDate}`)) {
          return new Response(JSON.stringify(buildGroupedResponse(previousBars)), {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        }

        throw new Error(`Unexpected Massive request: ${String(input)}`);
      };

      const provider = new PolygonMarketDataProvider("demo", cacheDir, fetchMock, ["https://api.massive.com"]);
      const first = await provider.getCloseReport(currentDate);
      const afterFirstRun = requestCount;
      const second = await provider.getCloseReport(currentDate);

      expect(afterFirstRun).toBe(2);
      expect(requestCount).toBe(2);
      expect(second.tradeDate).toBe(first.tradeDate);
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("falls back from api.massive.com to api.polygon.io when the first host returns 403", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = new URL(String(input));

      if (url.origin === "https://api.massive.com") {
        return new Response("forbidden", {
          status: 403,
          headers: { "Content-Type": "text/plain" }
        });
      }

      const pathname = url.pathname;

      if (pathname.endsWith(`/${currentDate}`)) {
        return new Response(JSON.stringify(buildGroupedResponse(currentBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      if (pathname.endsWith(`/${previousDate}`)) {
        return new Response(JSON.stringify(buildGroupedResponse(previousBars)), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      throw new Error(`Unexpected Massive request: ${String(input)}`);
    };

    const provider = new PolygonMarketDataProvider("demo", undefined, fetchMock, [
      "https://api.massive.com",
      "https://api.polygon.io"
    ]);
    const report = await provider.getCloseReport(currentDate);

    expect(report.tradeDate).toBe(currentDate);
    expect(report.indices.sp500.symbol).toBe("SPY");
  });
});
