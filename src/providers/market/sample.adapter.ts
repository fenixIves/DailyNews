import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { StandardMarketReport } from "../../domain/market-report";
import type { MarketDataProvider } from "../../domain/provider";

const SAMPLE_SECTORS = [
  { ticker: "XLK", name: "Technology", close: 229.41, changePct: 1.84 },
  { ticker: "XLY", name: "Consumer Discretionary", close: 188.27, changePct: 1.13 },
  { ticker: "XLF", name: "Financials", close: 46.82, changePct: 0.92 },
  { ticker: "XLI", name: "Industrials", close: 129.76, changePct: 0.71 },
  { ticker: "XLC", name: "Communication Services", close: 98.53, changePct: 0.64 },
  { ticker: "XLV", name: "Health Care", close: 145.22, changePct: 0.42 },
  { ticker: "XLB", name: "Materials", close: 91.11, changePct: 0.28 },
  { ticker: "XLP", name: "Consumer Staples", close: 79.65, changePct: -0.08 },
  { ticker: "XLU", name: "Utilities", close: 71.04, changePct: -0.37 },
  { ticker: "XLE", name: "Energy", close: 92.7, changePct: -0.66 },
  { ticker: "XLRE", name: "Real Estate", close: 39.82, changePct: -0.91 }
];

const SAMPLE_MAG7 = [
  { ticker: "AAPL", name: "Apple", close: 189.84, change: 2.11, changePct: 1.12, volume: 58600000 },
  { ticker: "MSFT", name: "Microsoft", close: 421.56, change: 4.83, changePct: 1.16, volume: 21400000 },
  { ticker: "NVDA", name: "NVIDIA", close: 905.11, change: 28.12, changePct: 3.2, volume: 63200000 },
  { ticker: "AMZN", name: "Amazon", close: 182.74, change: 1.89, changePct: 1.05, volume: 36200000 },
  { ticker: "GOOGL", name: "Alphabet", close: 167.42, change: 1.27, changePct: 0.76, volume: 27100000 },
  { ticker: "META", name: "Meta Platforms", close: 489.38, change: 7.44, changePct: 1.54, volume: 19800000 },
  { ticker: "TSLA", name: "Tesla", close: 174.37, change: 4.62, changePct: 2.72, volume: 119400000 }
];

export class SampleMarketDataProvider implements MarketDataProvider {
  readonly name = "sample";

  constructor(private readonly reportFilePath?: string) {}

  async getCloseReport(dateEt: string): Promise<StandardMarketReport> {
    if (this.reportFilePath) {
      const content = await readFile(resolve(this.reportFilePath), "utf8");
      const parsed = JSON.parse(content) as Partial<StandardMarketReport>;

      return {
        ...parsed,
        tradeDate: parsed.tradeDate ?? dateEt,
        asOfEt: parsed.asOfEt ?? `${dateEt}T16:10:00-04:00`
      } as StandardMarketReport;
    }

    return {
      tradeDate: dateEt,
      asOfEt: `${dateEt}T16:10:00-04:00`,
      indices: {
        sp500: {
          label: "S&P 500",
          symbol: "SPX",
          close: 5236.91,
          change: 41.72,
          changePct: 0.8
        },
        nasdaq: {
          label: "Nasdaq Composite",
          symbol: "IXIC",
          close: 16510.44,
          change: 214.31,
          changePct: 1.32
        },
        dow: {
          label: "Dow Jones Industrial Average",
          symbol: "DJI",
          close: 39280.15,
          change: 96.48,
          changePct: 0.25
        },
        russell2000: {
          label: "Russell 2000",
          symbol: "RUT",
          close: 2085.12,
          change: 29.11,
          changePct: 1.42
        },
        vix: {
          label: "CBOE Volatility Index",
          symbol: "VIX",
          close: 13.84,
          change: -0.71,
          changePct: -4.88
        }
      },
      totalEquityVolume: 12100000000,
      crossAssets: [
        { category: "commodity", label: "Gold (GLD proxy)", symbol: "GLD", close: 214.63, change: 1.42, changePct: 0.67 },
        { category: "commodity", label: "Silver (SLV proxy)", symbol: "SLV", close: 27.84, change: 0.31, changePct: 1.13 },
        { category: "commodity", label: "Crude Oil (USO proxy)", symbol: "USO", close: 79.12, change: -0.58, changePct: -0.73 },
        { category: "crypto", label: "Bitcoin (IBIT proxy)", symbol: "IBIT", close: 41.22, change: 2.14, changePct: 5.47 },
        { category: "crypto", label: "Ether (ETHA proxy)", symbol: "ETHA", close: 23.48, change: 1.02, changePct: 4.54 }
      ],
      mag7: SAMPLE_MAG7,
      sectorEtfs: SAMPLE_SECTORS.map((sector, index) => ({
        ...sector,
        rank: index + 1
      })),
      breadth: {
        advancers: 1960,
        decliners: 1102,
        unchanged: 813,
        advanceDeclineRatio: 1.78,
        upVolume: 7450000000,
        downVolume: 4520000000
      },
      movers: {
        topGainers: [
          { ticker: "PLTR", name: "Palantir", close: 29.45, changePct: 8.4, volume: 98700000 },
          { ticker: "SMCI", name: "Super Micro Computer", close: 972.18, changePct: 7.9, volume: 15400000 },
          { ticker: "APP", name: "AppLovin", close: 76.64, changePct: 7.1, volume: 18300000 }
        ],
        topLosers: [
          { ticker: "ENPH", name: "Enphase Energy", close: 98.72, changePct: -6.2, volume: 9120000 },
          { ticker: "CVS", name: "CVS Health", close: 67.58, changePct: -4.9, volume: 12500000 },
          { ticker: "MRNA", name: "Moderna", close: 118.14, changePct: -4.3, volume: 8700000 }
        ],
        mostActive: [
          { ticker: "NVDA", name: "NVIDIA", close: 905.11, changePct: 3.2, volume: 63200000 },
          { ticker: "TSLA", name: "Tesla", close: 174.37, changePct: 2.7, volume: 119400000 },
          { ticker: "AMD", name: "AMD", close: 164.22, changePct: 2.9, volume: 71100000 }
        ]
      },
      signals: {
        leadingSector: "Technology",
        laggingSector: "Real Estate",
        marketStyle: "mixed",
        leadership: [],
        weakness: []
      },
      drivers: [],
      raw: {
        source: "sample",
        note: "Built-in local validation fixture"
      }
    };
  }
}
