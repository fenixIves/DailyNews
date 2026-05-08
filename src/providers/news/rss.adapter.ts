import type {
  DriverCategory,
  DriverSnapshot,
  StandardMarketReport
} from "../../domain/market-report";
import type { NewsProvider } from "../../domain/provider";

interface RssFeedConfig {
  category: string;
  source: string;
  url: string;
}

interface ParsedRssItem {
  category: string;
  description?: string;
  publishedAt?: Date;
  publishedAtEt?: string;
  source: string;
  title: string;
  tradeDateEt?: string;
  url: string;
}

interface ScoredRssItem extends ParsedRssItem {
  category: DriverCategory;
  note: string;
  score: number;
}

const DEFAULT_FEEDS: readonly RssFeedConfig[] = [
  {
    category: "Markets",
    source: "Nasdaq RSS",
    url: "https://www.nasdaq.com/feed/rssoutbound?category=Markets"
  },
  {
    category: "Stocks",
    source: "Nasdaq RSS",
    url: "https://www.nasdaq.com/feed/rssoutbound?category=Stocks"
  },
  {
    category: "Technology",
    source: "Nasdaq RSS",
    url: "https://www.nasdaq.com/feed/rssoutbound?category=Technology"
  }
];

const DEFAULT_TIMEZONE = "America/New_York";
const MARKET_KEYWORDS = [
  { label: "大盘", terms: ["s&p 500", "sp500", "nasdaq", "dow", "russell", "vix", "wall street", "stock market"] },
  { label: "利率", terms: ["fed", "federal reserve", "yield", "treasury", "rate cut", "rates", "bond"] },
  { label: "通胀", terms: ["inflation", "cpi", "pce", "ppi"] },
  { label: "就业", terms: ["jobs report", "nonfarm", "payrolls", "unemployment"] },
  { label: "油价", terms: ["oil", "crude", "opec", "gasoline", "energy prices"] },
  { label: "财报", terms: ["earnings", "guidance", "revenue", "profit", "forecast"] },
  { label: "AI/半导体", terms: ["ai", "artificial intelligence", "semiconductor", "chip", "gpu"] }
] as const;

const STOCK_KEYWORDS = ["shares", "stock", "earnings", "guidance", "results", "profit warning"] as const;
const TRANSCRIPT_KEYWORDS = ["transcript", "earnings call transcript", "earnings transcript"] as const;

const SECTOR_KEYWORDS: Record<string, string[]> = {
  "Communication Services": ["communication services", "media", "advertising", "telecom", "streaming"],
  "Consumer Discretionary": ["consumer discretionary", "consumer spending", "retail", "e-commerce", "autos", "travel"],
  "Consumer Staples": ["consumer staples", "grocery", "beverage", "household products"],
  Energy: ["energy", "oil", "gas", "crude", "refiner"],
  Financials: ["financials", "banks", "banking", "insurers", "brokerage", "credit"],
  "Health Care": ["health care", "healthcare", "biotech", "pharma", "medical device"],
  Industrials: ["industrials", "aerospace", "defense", "machinery", "transportation"],
  Materials: ["materials", "chemicals", "metals", "mining", "steel"],
  "Real Estate": ["real estate", "reit", "property", "commercial real estate", "housing"],
  Technology: ["technology", "tech", "software", "semiconductor", "chip", "cloud", "ai"],
  Utilities: ["utilities", "power grid", "electric utility", "natural gas utility"]
};

function containsTerm(haystack: string, term: string): boolean {
  const normalizedTerm = term.trim().toLowerCase();

  if (normalizedTerm.length === 0) {
    return false;
  }

  if (/^[a-z0-9]+$/.test(normalizedTerm)) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(normalizedTerm)}([^a-z0-9]|$)`, "i");
    return pattern.test(haystack);
  }

  if (/^[a-z0-9][a-z0-9\s&/+.-]*[a-z0-9]$/i.test(normalizedTerm)) {
    const pattern = new RegExp(
      `(^|[^a-z0-9])${escapeRegExp(normalizedTerm).replace(/\\ /g, "\\s+")}([^a-z0-9]|$)`,
      "i"
    );
    return pattern.test(haystack);
  }

  return haystack.includes(normalizedTerm);
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCharCode(Number.parseInt(decimal, 10)));
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractTagValue(block: string, tagName: string): string | undefined {
  const pattern = new RegExp(`<${escapeRegExp(tagName)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeRegExp(tagName)}>`, "i");
  return pattern.exec(block)?.[1];
}

function formatInTimeZone(date: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date);

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second")
  };
}

function toTradeDateEt(date: Date): string {
  const parts = formatInTimeZone(date, DEFAULT_TIMEZONE);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function toTimestampEt(date: Date): string {
  const parts = formatInTimeZone(date, DEFAULT_TIMEZONE);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} US/Eastern`;
}

function inferSource(link: string, fallback: string): string {
  try {
    const hostname = new URL(link).hostname.replace(/^www\./, "");

    if (hostname === "nasdaq.com") {
      return "Nasdaq";
    }

    const base = hostname.split(".")[0];
    return base.length > 0 ? base[0].toUpperCase() + base.slice(1) : fallback;
  } catch {
    return fallback;
  }
}

function parseRssItems(xml: string, feed: RssFeedConfig): ParsedRssItem[] {
  const matches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const items: ParsedRssItem[] = [];

  for (const block of matches) {
    const title = extractTagValue(block, "title");
    const link = extractTagValue(block, "link");

    if (!title || !link) {
      continue;
    }

    const description = extractTagValue(block, "description");
    const pubDateRaw = extractTagValue(block, "pubDate");
    const publishedAt = pubDateRaw ? new Date(decodeXml(pubDateRaw).trim()) : undefined;
    const validPublishedAt =
      publishedAt && !Number.isNaN(publishedAt.valueOf()) ? publishedAt : undefined;

    items.push({
      category: feed.category,
      description: description ? stripHtml(decodeXml(description)) : undefined,
      publishedAt: validPublishedAt,
      publishedAtEt: validPublishedAt ? toTimestampEt(validPublishedAt) : undefined,
      source: inferSource(decodeXml(link).trim(), feed.source),
      title: stripHtml(decodeXml(title)).trim(),
      tradeDateEt: validPublishedAt ? toTradeDateEt(validPublishedAt) : undefined,
      url: decodeXml(link).trim()
    });
  }

  return items;
}

function rankLabels(labels: Iterable<string>): string[] {
  return [...new Set(labels)].slice(0, 3);
}

function collectTrackedStocks(report: StandardMarketReport): Array<{ label: string; terms: string[] }> {
  const tracked = new Map<string, { label: string; terms: string[] }>();

  for (const mover of [
    ...report.movers.topGainers,
    ...report.movers.topLosers,
    ...report.movers.mostActive
  ]) {
    const key = mover.ticker.toUpperCase();

    if (!tracked.has(key)) {
      const terms = [mover.ticker.toLowerCase()];

      if (mover.name) {
        terms.push(mover.name.toLowerCase());
      }

      tracked.set(key, {
        label: mover.ticker.toUpperCase(),
        terms
      });
    }
  }

  return [...tracked.values()];
}

function determineCategory(scores: Record<DriverCategory, number>): DriverCategory | undefined {
  if (
    scores.stock >= 4 &&
    scores.stock >= scores.sector &&
    scores.stock + 1 >= scores.macro
  ) {
    return "stock";
  }

  if (
    scores.sector >= 3 &&
    scores.sector >= scores.stock &&
    scores.sector + 1 >= scores.macro
  ) {
    return "sector";
  }

  if (scores.macro >= 3) {
    return "macro";
  }

  return undefined;
}

function scoreItem(item: ParsedRssItem, report: StandardMarketReport): ScoredRssItem | undefined {
  const haystack = `${item.title} ${item.description ?? ""}`.toLowerCase();
  const labels: string[] = [];
  const scores: Record<DriverCategory, number> = {
    macro: 0,
    sector: 0,
    stock: 0
  };
  const stockMatches: string[] = [];
  let sectorMatched = false;
  let macroMatched = false;

  if (item.tradeDateEt && item.tradeDateEt !== report.tradeDate) {
    return undefined;
  }

  if (item.category === "Markets") {
    scores.macro += 2;
    labels.push("大盘");
  } else if (item.category === "Stocks") {
    scores.stock += 1;
  } else if (item.category === "Technology") {
    scores.sector += 2;
    labels.push("Technology");
  }

  for (const keyword of MARKET_KEYWORDS) {
    if (keyword.terms.some((term) => containsTerm(haystack, term))) {
      if (keyword.label === "大盘" || keyword.label === "利率" || keyword.label === "通胀" || keyword.label === "就业") {
        scores.macro += 2;
        macroMatched = true;
      } else if (keyword.label === "油价") {
        scores.macro += 1;
        scores.sector += 1;
        macroMatched = true;
        sectorMatched = true;
      } else if (keyword.label === "财报") {
        scores.stock += 2;
      } else if (keyword.label === "AI/半导体") {
        scores.sector += 2;
        scores.stock += 1;
        sectorMatched = true;
      }

      labels.push(keyword.label);
    }
  }

  for (const sector of report.sectorEtfs.map((item) => item.name)) {
    const terms = SECTOR_KEYWORDS[sector] ?? [sector.toLowerCase()];

    if (terms.some((term) => containsTerm(haystack, term.toLowerCase()))) {
      scores.sector += report.signals.leadership.includes(sector) ? 3 : 2;
      labels.push(sector);
      sectorMatched = true;
    }
  }

  if (STOCK_KEYWORDS.some((term) => containsTerm(haystack, term))) {
    scores.stock += 2;
  }

  for (const stock of collectTrackedStocks(report)) {
    if (stock.terms.some((term) => containsTerm(haystack, term))) {
      scores.stock += 3;
      labels.push(stock.label);
      stockMatches.push(stock.label);
    }
  }

  const isTranscriptLike = TRANSCRIPT_KEYWORDS.some((term) => containsTerm(haystack, term));

  if (isTranscriptLike && stockMatches.length === 0 && !sectorMatched && !macroMatched) {
    return undefined;
  }

  const category = determineCategory(scores);
  const score = scores.macro + scores.sector + scores.stock;

  if (!category || score < 3) {
    return undefined;
  }

  const noteLabels = rankLabels(labels);

  return {
    ...item,
    category,
    note: noteLabels.length > 0 ? `关联：${noteLabels.join(" / ")}` : "关联：市场整体",
    score
  };
}

export class RssNewsProvider implements NewsProvider {
  readonly name = "rss";

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly feeds: readonly RssFeedConfig[] = DEFAULT_FEEDS,
    private readonly timeoutMs = 8000
  ) {}

  async findDrivers(report: StandardMarketReport): Promise<DriverSnapshot[]> {
    const responses = await Promise.allSettled(this.feeds.map((feed) => this.fetchFeed(feed)));
    const items = responses
      .flatMap((response) => (response.status === "fulfilled" ? response.value : []))
      .map((item) => scoreItem(item, report))
      .filter((item): item is ScoredRssItem => Boolean(item));

    const deduped = new Map<string, ScoredRssItem>();

    for (const item of items) {
      const key = item.url || item.title.toLowerCase();
      const existing = deduped.get(key);

      if (!existing || item.score > existing.score) {
        deduped.set(key, item);
      }
    }

    return [...deduped.values()]
      .sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }

        const rightTime = right.publishedAt?.valueOf() ?? 0;
        const leftTime = left.publishedAt?.valueOf() ?? 0;
        return rightTime - leftTime;
      })
      .slice(0, 5)
      .map((item) => ({
        category: item.category,
        title: item.title,
        source: item.source,
        url: item.url,
        publishedAtEt: item.publishedAtEt,
        note: item.note
      }));
  }

  private async fetchFeed(feed: RssFeedConfig): Promise<ParsedRssItem[]> {
    const response = await this.fetchImpl(feed.url, {
      headers: {
        accept: "application/rss+xml, application/xml, text/xml"
      },
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      throw new Error(`RSS request failed with ${response.status} for ${feed.url}`);
    }

    const xml = await response.text();
    return parseRssItems(xml, feed);
  }
}
