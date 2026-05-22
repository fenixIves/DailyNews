import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import type { MarketDataProvider } from "../../domain/provider";
import type {
  BreadthSnapshot,
  CrossAssetSnapshot,
  IndexSnapshot,
  MoverSnapshot,
  SectorSnapshot,
  TrackedStockSnapshot,
  StandardMarketReport
} from "../../domain/market-report";
import { withRetry } from "../../utils/retry";

interface AlphaVantageDailyBar {
  "4. close"?: string;
  "5. volume"?: string;
}

interface AlphaVantageDailyResponse {
  "Time Series (Daily)"?: Record<string, AlphaVantageDailyBar>;
  Note?: string;
  Information?: string;
  "Error Message"?: string;
}

interface AlphaVantageMoverRow {
  ticker?: string;
  price?: string;
  change_amount?: string;
  change_percentage?: string;
  volume?: string;
}

interface AlphaVantageMoversResponse {
  last_updated?: string;
  top_gainers?: AlphaVantageMoverRow[];
  top_losers?: AlphaVantageMoverRow[];
  most_actively_traded?: AlphaVantageMoverRow[];
  Note?: string;
  Information?: string;
  "Error Message"?: string;
}

interface AlphaVantageDailySnapshot {
  tradeDate: string;
  close: number;
  previousClose: number;
  volume?: number;
}

interface AlphaVantageMoversSnapshot {
  lastUpdated?: string;
  tradeDate?: string;
  availability: "available" | "stale_trade_date" | "pre_close" | "missing_timestamp";
  topGainers: MoverSnapshot[];
  topLosers: MoverSnapshot[];
  mostActive: MoverSnapshot[];
}

interface AlphaVantageLastUpdatedParts {
  tradeDate: string;
  timeEt: string;
}

interface AlphaVantageProviderOptions {
  enableMag7?: boolean;
}

interface CachedAlphaVantageDailySnapshot extends AlphaVantageDailySnapshot {
  cachedAt: string;
}

interface CachedAlphaVantageMoversSnapshot extends AlphaVantageMoversSnapshot {
  cachedAt: string;
}

const INDEX_PROXIES = [
  { key: "sp500", symbol: "SPY", label: "S&P 500 (SPY proxy)" },
  { key: "nasdaq", symbol: "QQQ", label: "Nasdaq Composite (QQQ proxy)" },
  { key: "dow", symbol: "DIA", label: "Dow Jones Industrial Average (DIA proxy)" },
  { key: "russell2000", symbol: "IWM", label: "Russell 2000 (IWM proxy)" },
  { key: "vix", symbol: "VIXY", label: "Short-Term Volatility ETF (VIXY proxy)" }
] as const;

const SECTOR_ETFS = [
  { symbol: "XLC", name: "Communication Services" },
  { symbol: "XLY", name: "Consumer Discretionary" },
  { symbol: "XLP", name: "Consumer Staples" },
  { symbol: "XLE", name: "Energy" },
  { symbol: "XLF", name: "Financials" },
  { symbol: "XLV", name: "Health Care" },
  { symbol: "XLI", name: "Industrials" },
  { symbol: "XLB", name: "Materials" },
  { symbol: "XLRE", name: "Real Estate" },
  { symbol: "XLK", name: "Technology" },
  { symbol: "XLU", name: "Utilities" }
] as const;

const CROSS_ASSET_PROXIES = [
  { category: "commodity", symbol: "GLD", label: "Gold (GLD proxy)" },
  { category: "commodity", symbol: "SLV", label: "Silver (SLV proxy)" },
  { category: "commodity", symbol: "USO", label: "Crude Oil (USO proxy)" },
  { category: "crypto", symbol: "IBIT", label: "Bitcoin (IBIT proxy)" },
  { category: "crypto", symbol: "ETHA", label: "Ether (ETHA proxy)" }
] as const;

const MAG7_STOCKS = [
  { symbol: "AAPL", name: "Apple" },
  { symbol: "MSFT", name: "Microsoft" },
  { symbol: "NVDA", name: "NVIDIA" },
  { symbol: "AMZN", name: "Amazon" },
  { symbol: "GOOGL", name: "Alphabet" },
  { symbol: "META", name: "Meta Platforms" },
  { symbol: "TSLA", name: "Tesla" }
] as const;

function parseNumber(value: string | undefined, field: string): number {
  const parsed = Number.parseFloat(value ?? "");

  if (!Number.isFinite(parsed)) {
    throw new Error(`Alpha Vantage response missing numeric field: ${field}.`);
  }

  return parsed;
}

function toChangeSnapshot(params: {
  symbol: string;
  label: string;
  snapshot: AlphaVantageDailySnapshot;
}): IndexSnapshot {
  const change = params.snapshot.close - params.snapshot.previousClose;

  return {
    label: params.label,
    symbol: params.symbol,
    close: params.snapshot.close,
    change,
    changePct: params.snapshot.previousClose === 0 ? 0 : (change / params.snapshot.previousClose) * 100
  };
}

function toSectorSnapshot(params: {
  symbol: string;
  name: string;
  snapshot: AlphaVantageDailySnapshot;
  rank: number;
}): SectorSnapshot {
  const change = params.snapshot.close - params.snapshot.previousClose;

  return {
    ticker: params.symbol,
    name: params.name,
    close: params.snapshot.close,
    changePct: params.snapshot.previousClose === 0 ? 0 : (change / params.snapshot.previousClose) * 100,
    rank: params.rank
  };
}

function toMoverSnapshot(row: AlphaVantageMoverRow): MoverSnapshot {
  return {
    ticker: row.ticker ?? "UNKNOWN",
    close: row.price ? parseNumber(row.price, "price") : undefined,
    changePct: parseNumber(row.change_percentage, "change_percentage"),
    volume: row.volume ? parseNumber(row.volume, "volume") : undefined
  };
}

function toCrossAssetSnapshot(params: {
  category: CrossAssetSnapshot["category"];
  symbol: string;
  label: string;
  snapshot: AlphaVantageDailySnapshot;
}): CrossAssetSnapshot {
  const change = params.snapshot.close - params.snapshot.previousClose;

  return {
    category: params.category,
    label: params.label,
    symbol: params.symbol,
    close: params.snapshot.close,
    change,
    changePct: params.snapshot.previousClose === 0 ? 0 : (change / params.snapshot.previousClose) * 100
  };
}

function toTrackedStockSnapshot(params: {
  symbol: string;
  name: string;
  snapshot: AlphaVantageDailySnapshot;
}): TrackedStockSnapshot {
  const change = params.snapshot.close - params.snapshot.previousClose;

  return {
    ticker: params.symbol,
    name: params.name,
    close: params.snapshot.close,
    change,
    changePct: params.snapshot.previousClose === 0 ? 0 : (change / params.snapshot.previousClose) * 100,
    volume: params.snapshot.volume
  };
}

function extractTradeDate(value?: string): string | undefined {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})\b/);
  return match?.[1];
}

function parseLastUpdatedParts(value?: string): AlphaVantageLastUpdatedParts | undefined {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\b/);

  if (!match) {
    return undefined;
  }

  return {
    tradeDate: match[1],
    timeEt: match[2]
  };
}

export class AlphaVantageMarketDataProvider implements MarketDataProvider {
  readonly name = "alpha-vantage";

  constructor(
    private readonly apiKey: string,
    private readonly cacheDir?: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly requestDelayMs = 200,
    private readonly options: AlphaVantageProviderOptions = {}
  ) {}

  async getCloseReport(dateEt: string): Promise<StandardMarketReport> {
    const mag7Stocks = this.options.enableMag7 ? MAG7_STOCKS : [];
    const symbols = [
      ...INDEX_PROXIES.map((item) => item.symbol),
      ...SECTOR_ETFS.map((item) => item.symbol),
      ...CROSS_ASSET_PROXIES.map((item) => item.symbol),
      ...mag7Stocks.map((item) => item.symbol)
    ];
    const seriesBySymbol = await this.fetchDailySnapshots(symbols, dateEt);
    const movers = await this.fetchMovers(dateEt);

    const indices = {
      sp500: toChangeSnapshot({
        symbol: INDEX_PROXIES[0].symbol,
        label: INDEX_PROXIES[0].label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[0].symbol)
      }),
      nasdaq: toChangeSnapshot({
        symbol: INDEX_PROXIES[1].symbol,
        label: INDEX_PROXIES[1].label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[1].symbol)
      }),
      dow: toChangeSnapshot({
        symbol: INDEX_PROXIES[2].symbol,
        label: INDEX_PROXIES[2].label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[2].symbol)
      }),
      russell2000: toChangeSnapshot({
        symbol: INDEX_PROXIES[3].symbol,
        label: INDEX_PROXIES[3].label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[3].symbol)
      }),
      vix: toChangeSnapshot({
        symbol: INDEX_PROXIES[4].symbol,
        label: INDEX_PROXIES[4].label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[4].symbol)
      })
    };

    const sectorEtfs = SECTOR_ETFS.map((sector, index) =>
      toSectorSnapshot({
        symbol: sector.symbol,
        name: sector.name,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, sector.symbol),
        rank: index + 1
      })
    );
    const crossAssets = CROSS_ASSET_PROXIES.map((asset) =>
      toCrossAssetSnapshot({
        category: asset.category,
        symbol: asset.symbol,
        label: asset.label,
        snapshot: this.getSnapshotOrThrow(seriesBySymbol, asset.symbol)
      })
    );
    const mag7 =
      mag7Stocks.length > 0
        ? mag7Stocks.map((stock) =>
            toTrackedStockSnapshot({
              symbol: stock.symbol,
              name: stock.name,
              snapshot: this.getSnapshotOrThrow(seriesBySymbol, stock.symbol)
            })
          )
        : undefined;

    const tradeDate = this.getSnapshotOrThrow(seriesBySymbol, INDEX_PROXIES[0].symbol).tradeDate;
    const breadth = this.buildBreadthSnapshot(sectorEtfs, movers.mostActive);
    const totalEquityVolume =
      movers.mostActive.length > 0
        ? movers.mostActive.reduce((sum, item) => sum + (item.volume ?? 0), 0)
        : undefined;

    return {
      tradeDate,
      asOfEt: movers.lastUpdated ?? `${tradeDate} 16:00:00 US/Eastern`,
      indices,
      totalEquityVolume,
      crossAssets,
      mag7,
      sectorEtfs,
      breadth,
      movers: {
        topGainers: movers.topGainers,
        topLosers: movers.topLosers,
        mostActive: movers.mostActive
      },
      signals: {
        leadingSector: sectorEtfs[0]?.name ?? "",
        laggingSector: sectorEtfs[sectorEtfs.length - 1]?.name ?? "",
        marketStyle: "mixed",
        leadership: sectorEtfs.slice(0, 3).map((item) => item.name),
        weakness: sectorEtfs.slice(-3).map((item) => item.name)
      },
      drivers: [],
      raw: {
        provider: this.name,
        indexProxies: INDEX_PROXIES,
        crossAssetProxies: CROSS_ASSET_PROXIES,
        mag7Enabled: mag7Stocks.length > 0,
        mag7StocksTracked: mag7Stocks,
        estimatedRequestCountPerFreshTradeDate:
          INDEX_PROXIES.length + SECTOR_ETFS.length + CROSS_ASSET_PROXIES.length + mag7Stocks.length + 1,
        breadthMethod: "derived from sector ETF direction and most active volume",
        requestedTradeDate: dateEt,
        marketSessionEt: {
          open: "09:30:00",
          close: "16:00:00"
        },
        moversAvailability: movers.availability,
        moversLastUpdated: movers.lastUpdated,
        moversTradeDate: movers.tradeDate,
        moversMatchedRequestedTradeDate: movers.tradeDate === tradeDate
      }
    };
  }

  private async fetchDailySnapshots(
    symbols: string[],
    dateEt: string
  ): Promise<Map<string, AlphaVantageDailySnapshot>> {
    const snapshots = new Map<string, AlphaVantageDailySnapshot>();

    for (const [index, symbol] of symbols.entries()) {
      if (index > 0 && this.requestDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.requestDelayMs));
      }

      snapshots.set(symbol, await this.fetchDailySnapshot(symbol, dateEt));
    }

    return snapshots;
  }

  private async fetchDailySnapshot(
    symbol: string,
    dateEt: string
  ): Promise<AlphaVantageDailySnapshot> {
    const cached = await this.readCache<CachedAlphaVantageDailySnapshot>(
      this.buildDailyCachePath(symbol, dateEt)
    );

    if (cached) {
      return cached;
    }

    const data = await this.query<AlphaVantageDailyResponse>({
      function: "TIME_SERIES_DAILY",
      symbol,
      outputsize: "compact"
    });
    const series = data["Time Series (Daily)"];

    if (!series) {
      throw new Error(`Alpha Vantage TIME_SERIES_DAILY missing for ${symbol}.`);
    }

    if (!(dateEt in series)) {
      throw new Error(
        `Alpha Vantage has no exact daily bar for ${symbol} on ${dateEt}. ` +
          "This pipeline treats the CLI date as the America/New_York trade date and will not silently fall back to an earlier bar."
      );
    }

    const orderedDates = Object.keys(series).sort((left, right) => right.localeCompare(left));
    const currentIndex = orderedDates.findIndex((item) => item === dateEt);
    const currentDate = orderedDates[currentIndex];
    const previousDate = orderedDates[currentIndex + 1];

    if (!previousDate) {
      throw new Error(`Alpha Vantage missing previous close for ${symbol} before ${currentDate}.`);
    }

    const currentBar = series[currentDate];
    const previousBar = series[previousDate];

    const snapshot = {
      tradeDate: currentDate,
      close: parseNumber(currentBar?.["4. close"], `${symbol}.4.close`),
      previousClose: parseNumber(previousBar?.["4. close"], `${symbol}.prev.4.close`),
      volume: currentBar?.["5. volume"] ? parseNumber(currentBar["5. volume"], `${symbol}.5.volume`) : undefined
    };

    await this.writeCache(this.buildDailyCachePath(symbol, dateEt), {
      ...snapshot,
      cachedAt: new Date().toISOString()
    });

    return snapshot;
  }

  private async fetchMovers(dateEt: string): Promise<AlphaVantageMoversSnapshot> {
    const cached = await this.readCache<CachedAlphaVantageMoversSnapshot>(
      this.buildMoversCachePath(dateEt)
    );

    if (cached) {
      return cached;
    }

    const data = await this.query<AlphaVantageMoversResponse>({
      function: "TOP_GAINERS_LOSERS"
    });
    const lastUpdatedParts = parseLastUpdatedParts(data.last_updated);

    if (!lastUpdatedParts) {
      return {
        lastUpdated: data.last_updated,
        availability: "missing_timestamp",
        topGainers: [],
        topLosers: [],
        mostActive: []
      };
    }

    if (lastUpdatedParts.tradeDate !== dateEt) {
      return {
        lastUpdated: data.last_updated,
        tradeDate: lastUpdatedParts.tradeDate,
        availability: "stale_trade_date",
        topGainers: [],
        topLosers: [],
        mostActive: []
      };
    }

    if (lastUpdatedParts.timeEt < "16:00:00") {
      return {
        lastUpdated: data.last_updated,
        tradeDate: lastUpdatedParts.tradeDate,
        availability: "pre_close",
        topGainers: [],
        topLosers: [],
        mostActive: []
      };
    }

    const snapshot = {
      lastUpdated: data.last_updated,
      tradeDate: lastUpdatedParts.tradeDate,
      availability: "available" as const,
      topGainers: (data.top_gainers ?? []).slice(0, 10).map(toMoverSnapshot),
      topLosers: (data.top_losers ?? []).slice(0, 10).map(toMoverSnapshot),
      mostActive: (data.most_actively_traded ?? []).slice(0, 10).map(toMoverSnapshot)
    };

    await this.writeCache(this.buildMoversCachePath(dateEt), {
      ...snapshot,
      cachedAt: new Date().toISOString()
    });

    return snapshot;
  }

  private buildBreadthSnapshot(
    sectorEtfs: SectorSnapshot[],
    mostActive: MoverSnapshot[]
  ): BreadthSnapshot {
    const advancers = sectorEtfs.filter((item) => item.changePct > 0).length;
    const decliners = sectorEtfs.filter((item) => item.changePct < 0).length;
    const unchanged = sectorEtfs.length - advancers - decliners;
    const upVolume = mostActive
      .filter((item) => item.changePct >= 0)
      .reduce((sum, item) => sum + (item.volume ?? 0), 0);
    const downVolume = mostActive
      .filter((item) => item.changePct < 0)
      .reduce((sum, item) => sum + (item.volume ?? 0), 0);

    return {
      advancers,
      decliners,
      unchanged,
      advanceDeclineRatio: decliners === 0 ? advancers : advancers / decliners,
      upVolume,
      downVolume
    };
  }

  private getSnapshotOrThrow(
    snapshots: Map<string, AlphaVantageDailySnapshot>,
    symbol: string
  ): AlphaVantageDailySnapshot {
    const snapshot = snapshots.get(symbol);

    if (!snapshot) {
      throw new Error(`Missing Alpha Vantage snapshot for ${symbol}.`);
    }

    return snapshot;
  }

  private async query<T extends object>(
    params: Record<string, string>
  ): Promise<T> {
    const searchParams = new URLSearchParams({
      apikey: this.apiKey,
      ...params
    });
    const url = `https://www.alphavantage.co/query?${searchParams.toString()}`;

    return withRetry(
      async () => {
        const response = await this.fetchImpl(url);

        if (!response.ok) {
          throw new Error(`Alpha Vantage request failed with ${response.status}.`);
        }

        const data = (await response.json()) as Record<string, unknown>;

        if (typeof data.Note === "string") {
          throw new Error(
            `Alpha Vantage rate limited the request. ${data.Note} Consider using premium or retrying later.`
          );
        }
        if (typeof data.Information === "string") {
          throw new Error(`Alpha Vantage info: ${data.Information}`);
        }
        if (typeof data["Error Message"] === "string") {
          throw new Error(`Alpha Vantage error: ${data["Error Message"]}`);
        }

        return data as T;
      },
      { retries: 1, minDelayMs: 800 }
    );
  }

  private buildDailyCachePath(symbol: string, dateEt: string): string | undefined {
    if (!this.cacheDir) {
      return undefined;
    }

    return resolve(this.cacheDir, "alpha-vantage", "daily", symbol, `${dateEt}.json`);
  }

  private buildMoversCachePath(dateEt: string): string | undefined {
    if (!this.cacheDir) {
      return undefined;
    }

    return resolve(this.cacheDir, "alpha-vantage", "movers", `${dateEt}.json`);
  }

  private async readCache<T>(filePath?: string): Promise<T | undefined> {
    if (!filePath) {
      return undefined;
    }

    try {
      const content = await readFile(filePath, "utf8");
      return JSON.parse(content) as T;
    } catch (error) {
      const maybeError = error as NodeJS.ErrnoException;

      if (maybeError.code === "ENOENT") {
        return undefined;
      }

      throw error;
    }
  }

  private async writeCache(filePath: string | undefined, value: object): Promise<void> {
    if (!filePath) {
      return;
    }

    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }
}
