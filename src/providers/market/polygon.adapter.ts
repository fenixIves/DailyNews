import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import type { MarketDataProvider } from "../../domain/provider";
import type {
  BreadthSnapshot,
  IndexSnapshot,
  MoverSnapshot,
  SectorSnapshot,
  TrackedStockSnapshot,
  StandardMarketReport
} from "../../domain/market-report";
import { withRetry } from "../../utils/retry";

interface MassiveGroupedBar {
  T?: string;
  c?: number;
  h?: number;
  l?: number;
  n?: number;
  o?: number;
  t?: number;
  v?: number;
  vw?: number;
}

interface MassiveGroupedDailyResponse {
  status?: string;
  request_id?: string;
  queryCount?: number;
  resultsCount?: number;
  results?: MassiveGroupedBar[];
  error?: string;
  message?: string;
}

interface MassiveCachedGroupedDailyResponse extends MassiveGroupedDailyResponse {
  cachedAt: string;
}

class MassiveHttpError extends Error {
  constructor(
    readonly status: number,
    readonly baseUrl: string,
    readonly responseBody?: string
  ) {
    super(
      responseBody
        ? `Massive request failed with ${status} at ${baseUrl}. ${responseBody}`
        : `Massive request failed with ${status} at ${baseUrl}.`
    );
  }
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

const MAG7_STOCKS = [
  { symbol: "AAPL", name: "Apple" },
  { symbol: "MSFT", name: "Microsoft" },
  { symbol: "NVDA", name: "NVIDIA" },
  { symbol: "AMZN", name: "Amazon" },
  { symbol: "GOOGL", name: "Alphabet" },
  { symbol: "META", name: "Meta Platforms" },
  { symbol: "TSLA", name: "Tesla" }
] as const;

const REQUIRED_SYMBOLS = [
  ...INDEX_PROXIES.map((item) => item.symbol),
  ...SECTOR_ETFS.map((item) => item.symbol),
  ...MAG7_STOCKS.map((item) => item.symbol)
];

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function formatDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function minusDays(dateEt: string, days: number): string {
  const date = parseDate(dateEt);
  date.setUTCDate(date.getUTCDate() - days);
  return formatDate(date);
}

function toMap(results: MassiveGroupedBar[]): Map<string, MassiveGroupedBar> {
  return new Map(
    results
      .filter((item): item is MassiveGroupedBar & { T: string } => typeof item.T === "string" && item.T.length > 0)
      .map((item) => [item.T, item])
  );
}

function parseNumber(value: number | undefined, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Massive grouped daily response missing numeric field: ${field}.`);
  }

  return value;
}

function buildIndexSnapshot(params: {
  current: MassiveGroupedBar;
  previous: MassiveGroupedBar;
  symbol: string;
  label: string;
}): IndexSnapshot {
  const currentClose = parseNumber(params.current.c, `${params.symbol}.c`);
  const previousClose = parseNumber(params.previous.c, `${params.symbol}.prev.c`);
  const change = currentClose - previousClose;

  return {
    label: params.label,
    symbol: params.symbol,
    close: currentClose,
    change,
    changePct: previousClose === 0 ? 0 : (change / previousClose) * 100
  };
}

function buildSectorSnapshot(params: {
  current: MassiveGroupedBar;
  previous: MassiveGroupedBar;
  symbol: string;
  name: string;
  rank: number;
}): SectorSnapshot {
  const currentClose = parseNumber(params.current.c, `${params.symbol}.c`);
  const previousClose = parseNumber(params.previous.c, `${params.symbol}.prev.c`);
  const change = currentClose - previousClose;

  return {
    ticker: params.symbol,
    name: params.name,
    close: currentClose,
    changePct: previousClose === 0 ? 0 : (change / previousClose) * 100,
    rank: params.rank
  };
}

function buildMoverSnapshot(params: {
  current: MassiveGroupedBar;
  previous: MassiveGroupedBar;
}): MoverSnapshot {
  const ticker = params.current.T ?? "UNKNOWN";
  const currentClose = parseNumber(params.current.c, `${ticker}.c`);
  const previousClose = parseNumber(params.previous.c, `${ticker}.prev.c`);
  const change = currentClose - previousClose;

  return {
    ticker,
    close: currentClose,
    changePct: previousClose === 0 ? 0 : (change / previousClose) * 100,
    volume: params.current.v
  };
}

function buildTrackedStockSnapshot(params: {
  current: MassiveGroupedBar;
  previous: MassiveGroupedBar;
  symbol: string;
  name: string;
}): TrackedStockSnapshot {
  const currentClose = parseNumber(params.current.c, `${params.symbol}.c`);
  const previousClose = parseNumber(params.previous.c, `${params.symbol}.prev.c`);
  const change = currentClose - previousClose;

  return {
    ticker: params.symbol,
    name: params.name,
    close: currentClose,
    change,
    changePct: previousClose === 0 ? 0 : (change / previousClose) * 100,
    volume: params.current.v
  };
}

export class PolygonMarketDataProvider implements MarketDataProvider {
  readonly name = "polygon";

  constructor(
    private readonly apiKey: string,
    private readonly cacheDir?: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly baseUrls = ["https://api.massive.com", "https://api.polygon.io"]
  ) {}

  async getCloseReport(dateEt: string): Promise<StandardMarketReport> {
    const current = await this.fetchGroupedDaily(dateEt);
    const currentBars = current.results ?? [];

    if (currentBars.length === 0) {
      throw new Error(
        `Massive grouped daily summary returned no stock bars for ${dateEt}. ` +
          "This pipeline treats the CLI date as the America/New_York trade date and requires an exact regular-session close dataset."
      );
    }

    const currentMap = toMap(currentBars);

    for (const symbol of REQUIRED_SYMBOLS) {
      if (!currentMap.has(symbol)) {
        throw new Error(`Massive grouped daily summary for ${dateEt} is missing required symbol ${symbol}.`);
      }
    }

    const previous = await this.fetchPreviousTradingDay(dateEt, currentMap);
    const previousMap = toMap(previous.response.results ?? []);

    const indices = {
      sp500: buildIndexSnapshot({
        current: this.getBarOrThrow(currentMap, "SPY", dateEt),
        previous: this.getBarOrThrow(previousMap, "SPY", previous.tradeDate),
        symbol: "SPY",
        label: INDEX_PROXIES[0].label
      }),
      nasdaq: buildIndexSnapshot({
        current: this.getBarOrThrow(currentMap, "QQQ", dateEt),
        previous: this.getBarOrThrow(previousMap, "QQQ", previous.tradeDate),
        symbol: "QQQ",
        label: INDEX_PROXIES[1].label
      }),
      dow: buildIndexSnapshot({
        current: this.getBarOrThrow(currentMap, "DIA", dateEt),
        previous: this.getBarOrThrow(previousMap, "DIA", previous.tradeDate),
        symbol: "DIA",
        label: INDEX_PROXIES[2].label
      }),
      russell2000: buildIndexSnapshot({
        current: this.getBarOrThrow(currentMap, "IWM", dateEt),
        previous: this.getBarOrThrow(previousMap, "IWM", previous.tradeDate),
        symbol: "IWM",
        label: INDEX_PROXIES[3].label
      }),
      vix: buildIndexSnapshot({
        current: this.getBarOrThrow(currentMap, "VIXY", dateEt),
        previous: this.getBarOrThrow(previousMap, "VIXY", previous.tradeDate),
        symbol: "VIXY",
        label: INDEX_PROXIES[4].label
      })
    };

    const sectorEtfs = SECTOR_ETFS.map((sector, index) =>
      buildSectorSnapshot({
        current: this.getBarOrThrow(currentMap, sector.symbol, dateEt),
        previous: this.getBarOrThrow(previousMap, sector.symbol, previous.tradeDate),
        symbol: sector.symbol,
        name: sector.name,
        rank: index + 1
      })
    );
    const mag7 = MAG7_STOCKS.map((stock) =>
      buildTrackedStockSnapshot({
        current: this.getBarOrThrow(currentMap, stock.symbol, dateEt),
        previous: this.getBarOrThrow(previousMap, stock.symbol, previous.tradeDate),
        symbol: stock.symbol,
        name: stock.name
      })
    );

    const breadth = this.buildBreadthSnapshot(currentBars, previousMap);
    const movers = this.buildMovers(currentBars, previousMap);
    const totalEquityVolume = currentBars.reduce((sum, bar) => sum + (bar.v ?? 0), 0);

    return {
      tradeDate: dateEt,
      asOfEt: `${dateEt} 16:00:00 US/Eastern`,
      indices,
      totalEquityVolume,
      mag7,
      sectorEtfs,
      breadth,
      movers,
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
        brand: "Massive (Polygon.io rebrand)",
        requestedTradeDate: dateEt,
        previousTradeDate: previous.tradeDate,
        mag7Stocks: MAG7_STOCKS,
        marketSessionEt: {
          open: "09:30:00",
          close: "16:00:00"
        },
        indexProxies: INDEX_PROXIES,
        groupedDailyResultsCount: current.resultsCount,
        previousGroupedDailyResultsCount: previous.response.resultsCount
      }
    };
  }

  private async fetchPreviousTradingDay(
    dateEt: string,
    currentMap: Map<string, MassiveGroupedBar>
  ): Promise<{ tradeDate: string; response: MassiveGroupedDailyResponse }> {
    for (let offset = 1; offset <= 7; offset += 1) {
      const candidateDate = minusDays(dateEt, offset);
      const response = await this.fetchGroupedDaily(candidateDate);
      const results = response.results ?? [];

      if (results.length === 0) {
        continue;
      }

      const candidateMap = toMap(results);
      const hasRequiredBars = REQUIRED_SYMBOLS.every((symbol) => candidateMap.has(symbol));

      if (hasRequiredBars) {
        return {
          tradeDate: candidateDate,
          response
        };
      }
    }

    const currentSymbols = Array.from(currentMap.keys()).slice(0, 10).join(", ");
    throw new Error(
      `Massive could not find a complete previous trading day dataset before ${dateEt}. ` +
        `Sample symbols seen on ${dateEt}: ${currentSymbols}`
    );
  }

  private async fetchGroupedDaily(dateEt: string): Promise<MassiveGroupedDailyResponse> {
    const cachePath = this.buildDailyCachePath(dateEt);
    const cached = await this.readCache<MassiveCachedGroupedDailyResponse>(cachePath);

    if (cached) {
      return cached;
    }

    const response = await this.query<MassiveGroupedDailyResponse>(
      `/v2/aggs/grouped/locale/us/market/stocks/${dateEt}`,
      {
        adjusted: "true",
        include_otc: "false"
      }
    );

    await this.writeCache(cachePath, {
      ...response,
      cachedAt: new Date().toISOString()
    });

    return response;
  }

  private buildBreadthSnapshot(
    currentBars: MassiveGroupedBar[],
    previousMap: Map<string, MassiveGroupedBar>
  ): BreadthSnapshot {
    let advancers = 0;
    let decliners = 0;
    let unchanged = 0;
    let upVolume = 0;
    let downVolume = 0;

    for (const current of currentBars) {
      const ticker = current.T;

      if (!ticker) {
        continue;
      }

      const previous = previousMap.get(ticker);

      if (!previous) {
        continue;
      }

      const currentClose = current.c;
      const previousClose = previous.c;

      if (typeof currentClose !== "number" || typeof previousClose !== "number") {
        continue;
      }

      if (currentClose > previousClose) {
        advancers += 1;
        upVolume += current.v ?? 0;
      } else if (currentClose < previousClose) {
        decliners += 1;
        downVolume += current.v ?? 0;
      } else {
        unchanged += 1;
      }
    }

    return {
      advancers,
      decliners,
      unchanged,
      advanceDeclineRatio: decliners === 0 ? advancers : advancers / decliners,
      upVolume,
      downVolume
    };
  }

  private buildMovers(
    currentBars: MassiveGroupedBar[],
    previousMap: Map<string, MassiveGroupedBar>
  ): StandardMarketReport["movers"] {
    const comparable = currentBars
      .filter((current): current is MassiveGroupedBar & { T: string; c: number } =>
        typeof current.T === "string" &&
        current.T.length > 0 &&
        typeof current.c === "number" &&
        typeof previousMap.get(current.T)?.c === "number"
      )
      .map((current) => ({
        current,
        previous: previousMap.get(current.T!)!
      }));

    const liquidComparable = comparable.filter((item) => (item.current.v ?? 0) >= 10000);

    const topGainers = [...liquidComparable]
      .sort((left, right) => this.getChangePct(right.current, right.previous) - this.getChangePct(left.current, left.previous))
      .slice(0, 10)
      .map((item) => buildMoverSnapshot(item));

    const topLosers = [...liquidComparable]
      .sort((left, right) => this.getChangePct(left.current, left.previous) - this.getChangePct(right.current, right.previous))
      .slice(0, 10)
      .map((item) => buildMoverSnapshot(item));

    const mostActive = [...comparable]
      .sort((left, right) => (right.current.v ?? 0) - (left.current.v ?? 0))
      .slice(0, 10)
      .map((item) => buildMoverSnapshot(item));

    return {
      topGainers,
      topLosers,
      mostActive
    };
  }

  private getChangePct(current: MassiveGroupedBar, previous: MassiveGroupedBar): number {
    const currentClose = parseNumber(current.c, `${current.T}.c`);
    const previousClose = parseNumber(previous.c, `${current.T}.prev.c`);

    if (previousClose === 0) {
      return 0;
    }

    return ((currentClose - previousClose) / previousClose) * 100;
  }

  private getBarOrThrow(
    bars: Map<string, MassiveGroupedBar>,
    symbol: string,
    dateEt: string
  ): MassiveGroupedBar {
    const bar = bars.get(symbol);

    if (!bar) {
      throw new Error(`Massive grouped daily summary missing ${symbol} for ${dateEt}.`);
    }

    return bar;
  }

  private async query<T extends object>(
    path: string,
    params: Record<string, string>
  ): Promise<T> {
    let lastError: unknown;

    for (const baseUrl of this.baseUrls) {
      const searchParams = new URLSearchParams({
        ...params,
        apiKey: this.apiKey
      });
      const url = `${baseUrl}${path}?${searchParams.toString()}`;

      try {
        return await withRetry(
          async () => {
            const response = await this.fetchImpl(url);

            if (response.status === 404) {
              throw new MassiveHttpError(404, baseUrl, `Endpoint not found at ${baseUrl}${path}.`);
            }

            if (!response.ok) {
              const responseBody = (await response.text()).trim().slice(0, 500);
              throw new MassiveHttpError(response.status, baseUrl, responseBody);
            }

            const data = (await response.json()) as Record<string, unknown>;

            if (typeof data.error === "string") {
              throw new Error(`Massive error: ${data.error}`);
            }
            if (typeof data.message === "string" && data.status !== "OK") {
              throw new Error(`Massive message: ${data.message}`);
            }

            return data as T;
          },
          { retries: 1, minDelayMs: 600 }
        );
      } catch (error) {
        lastError = error;

        const shouldTryNextBaseUrl =
          baseUrl !== this.baseUrls[this.baseUrls.length - 1] &&
          ((error instanceof MassiveHttpError && [401, 403, 404].includes(error.status)) ||
            String(error).includes("fetch failed") ||
            String(error).includes("ENOTFOUND"));

        if (shouldTryNextBaseUrl) {
          continue;
        }

        throw error;
      }
    }

    throw lastError;
  }

  private buildDailyCachePath(dateEt: string): string | undefined {
    if (!this.cacheDir) {
      return undefined;
    }

    return resolve(this.cacheDir, "polygon", "grouped-daily", `${dateEt}.json`);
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
