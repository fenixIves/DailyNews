import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type {
  ArticleVariant,
  GeneratedArticle,
  GeneratedArticleSet,
  StructuredSummary
} from "../../domain/article";
import type {
  DriverCategory,
  DriverSnapshot,
  MoverSnapshot,
  TrackedStockSnapshot,
  StandardMarketReport
} from "../../domain/market-report";
import type { Publisher, PublisherResult } from "../../domain/provider";
import { buildCrossAssetBrief } from "../../services/cross-asset-brief";
import { filterFocusMovers, isFocusDriver } from "../../services/market-focus-universe";
import { buildSpotlightStocks } from "../../services/stock-spotlight";

function formatSigned(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatMaybeNumber(value?: number): string {
  return value === undefined ? "-" : value.toLocaleString("en-US");
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function emphasize(value: string): string {
  return `**${value}**`;
}

function collectInstrumentAliases(report: StandardMarketReport): string[] {
  const aliases = new Set<string>();

  const addMany = (values: string[]): void => {
    for (const value of values) {
      const normalized = value.trim();
      if (normalized) {
        aliases.add(normalized);
      }
    }
  };

  const indexAliases = new Map<string, string[]>([
    ["SPX", ["SPX", "S&P 500", "标普500", "标普 500"]],
    ["SPY", ["SPY", "S&P 500", "标普500", "标普 500"]],
    ["IXIC", ["IXIC", "Nasdaq", "Nasdaq Composite", "纳指", "纳斯达克"]],
    ["QQQ", ["QQQ", "Nasdaq 100", "纳指", "纳斯达克"]],
    ["DJI", ["DJI", "Dow", "Dow Jones", "道指", "道琼斯"]],
    ["DIA", ["DIA", "Dow", "Dow Jones", "道指", "道琼斯"]],
    ["RUT", ["RUT", "Russell 2000", "罗素2000", "罗素 2000"]],
    ["IWM", ["IWM", "Russell 2000", "罗素2000", "罗素 2000"]],
    ["VIX", ["VIX"]],
    ["VIXY", ["VIXY"]]
  ]);

  const crossAssetAliases = new Map<string, string[]>([
    ["GLD", ["GLD", "黄金"]],
    ["SLV", ["SLV", "白银"]],
    ["USO", ["USO", "原油"]],
    ["IBIT", ["IBIT", "BTC", "比特币"]],
    ["ETHA", ["ETHA", "ETH", "以太坊"]]
  ]);

  addMany(
    [
      report.indices.sp500.symbol,
      report.indices.nasdaq.symbol,
      report.indices.dow.symbol,
      report.indices.russell2000.symbol,
      report.indices.vix.symbol
    ].flatMap((symbol) => indexAliases.get(symbol) ?? [symbol])
  );

  addMany(report.sectorEtfs.map((sector) => sector.ticker));
  addMany(
    (report.crossAssets ?? []).flatMap((asset) => crossAssetAliases.get(asset.symbol) ?? [asset.symbol])
  );
  addMany((report.mag7 ?? []).map((item) => item.ticker));
  addMany(report.movers.topGainers.map((item) => item.ticker));
  addMany(report.movers.topLosers.map((item) => item.ticker));
  addMany(report.movers.mostActive.map((item) => item.ticker));

  return [...aliases].sort((left, right) => right.length - left.length);
}

function boldInstrumentMentions(text: string, report: StandardMarketReport): string {
  let formatted = text;

  for (const token of collectInstrumentAliases(report)) {
    const pattern = /^[A-Za-z0-9.&+-]+$/.test(token)
      ? new RegExp(`(?<![A-Za-z0-9*])${escapeRegExp(token)}(?![A-Za-z0-9*])`, "g")
      : new RegExp(`(?<!\\*)${escapeRegExp(token)}(?!\\*)`, "g");

    formatted = formatted.replace(pattern, emphasize(token));
  }

  return formatted;
}

function renderOverviewTable(
  report: StandardMarketReport,
  summary: StructuredSummary
): string[] {
  return [
    "| 指标 | 内容 |",
    "| --- | --- |",
    `| 交易日 | ${report.tradeDate} |`,
    `| 截止时间 | ${report.asOfEt} |`,
    `| 市场风格 | ${report.signals.marketStyle} |`,
    `| 市场情绪 | ${summary.marketMood} |`,
    `| 领先板块 | ${report.signals.leadingSector} |`,
    `| 落后板块 | ${report.signals.laggingSector} |`,
    `| 总成交量 | ${formatMaybeNumber(report.totalEquityVolume)} |`
  ];
}

function renderIndexTable(report: StandardMarketReport): string[] {
  const rows = [
    report.indices.sp500,
    report.indices.nasdaq,
    report.indices.dow,
    report.indices.russell2000,
    report.indices.vix
  ];

  return [
    "| 指数 | 收盘 | 涨跌 | 涨跌幅 |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map(
      (item) =>
        `| ${item.label} (${emphasize(item.symbol)}) | ${item.close.toFixed(2)} | ${formatSigned(item.change)} | ${formatPct(item.changePct)} |`
    )
  ];
}

function renderCrossAssetTable(report: StandardMarketReport): string[] {
  const rows = report.crossAssets ?? [];

  if (rows.length === 0) {
    return ["- 当前数据源未提供跨资产观察。"];
  }

  return [
    "| 资产 | 代码 | 收盘 | 涨跌 | 涨跌幅 |",
    "| --- | --- | ---: | ---: | ---: |",
    ...rows.map(
      (item) =>
        `| ${item.label} | ${emphasize(item.symbol)} | ${item.close.toFixed(2)} | ${formatSigned(item.change)} | ${formatPct(item.changePct)} |`
    )
  ];
}

function renderCrossAssetSection(report: StandardMarketReport): string[] {
  const brief = buildCrossAssetBrief(report);

  return [
    "### 跨资产观察",
    "",
    ...renderCrossAssetTable(report),
    ...(brief ? ["", `- 跨资产解读：${brief}`] : [])
  ];
}

function renderMag7Table(items: TrackedStockSnapshot[]): string[] {
  return [
    "| 代码 | 名称 | 收盘 | 涨跌 | 涨跌幅 | 成交量 |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
    ...items.map(
      (item) =>
        `| ${emphasize(item.ticker)} | ${escapeCell(item.name)} | ${item.close.toFixed(2)} | ${formatSigned(item.change)} | ${formatPct(item.changePct)} | ${formatMaybeNumber(item.volume)} |`
    )
  ];
}

function renderMag7Section(report: StandardMarketReport): string[] {
  const items = report.mag7 ?? [];
  const mag7Enabled = report.raw?.mag7Enabled;

  if (items.length === 0) {
    if (mag7Enabled === false) {
      return [
        "### 美股七姐妹",
        "",
        "- 当前 Alpha 免费模式默认关闭七姐妹跟踪；如需启用，可设置 `ALPHA_VANTAGE_ENABLE_MAG7=true`。"
      ];
    }

    return ["### 美股七姐妹", "", "- 当前数据源未提供七姐妹日涨跌。"];
  }

  return [
    "### 美股七姐妹",
    "",
    ...renderMag7Table(items)
  ];
}

function renderBreadthTable(report: StandardMarketReport): string[] {
  return [
    "| 指标 | 数值 |",
    "| --- | ---: |",
    `| 上涨家数 | ${report.breadth.advancers} |`,
    `| 下跌家数 | ${report.breadth.decliners} |`,
    `| 平盘家数 | ${report.breadth.unchanged} |`,
    `| 涨跌比 | ${report.breadth.advanceDeclineRatio.toFixed(2)} |`,
    `| 上涨成交量 | ${formatMaybeNumber(report.breadth.upVolume)} |`,
    `| 下跌成交量 | ${formatMaybeNumber(report.breadth.downVolume)} |`
  ];
}

function renderSectorTable(report: StandardMarketReport): string[] {
  return [
    "| 排名 | 板块 | 代码 | 收盘 | 涨跌幅 |",
    "| ---: | --- | --- | ---: | ---: |",
    ...report.sectorEtfs.map(
      (sector) =>
        `| ${sector.rank} | ${sector.name} | ${emphasize(sector.ticker)} | ${sector.close.toFixed(2)} | ${formatPct(sector.changePct)} |`
    )
  ];
}

function renderMoverTable(title: string, items: MoverSnapshot[]): string[] {
  return [
    `### ${title}`,
    "| 代码 | 名称 | 收盘 | 涨跌幅 | 成交量 |",
    "| --- | --- | ---: | ---: | ---: |",
    ...items.map(
      (item) =>
        `| ${emphasize(item.ticker)} | ${escapeCell(item.name ?? "-")} | ${item.close?.toFixed(2) ?? "-"} | ${formatPct(item.changePct)} | ${formatMaybeNumber(item.volume)} |`
    )
  ];
}

function describeMoverGap(report: StandardMarketReport): string {
  const availability =
    typeof report.raw?.moversAvailability === "string" ? report.raw.moversAvailability : undefined;

  switch (availability) {
    case "stale_trade_date":
      return "数据源返回的 movers 快照仍停留在更早交易日，为避免错日数据混入，本期留空。";
    case "pre_close":
      return "数据源提供的 movers 更新时间早于美东 16:00 收盘，为避免盘中数据混入，本期留空。";
    case "missing_timestamp":
      return "数据源没有提供可核验的 movers 时间戳，本期留空。";
    default:
      return "该交易日暂未拿到严格匹配报告日期的 movers 数据。";
  }
}

function renderMoversSection(report: StandardMarketReport): string[] {
  const sections: string[] = ["## 个股动向", ""];
  const topGainers = filterFocusMovers(report.movers.topGainers);
  const topLosers = filterFocusMovers(report.movers.topLosers);
  const mostActive = filterFocusMovers(report.movers.mostActive);
  const hasAnyMovers =
    topGainers.length > 0 ||
    topLosers.length > 0 ||
    mostActive.length > 0;

  if (!hasAnyMovers) {
    const hadRawMovers =
      report.movers.topGainers.length > 0 ||
      report.movers.topLosers.length > 0 ||
      report.movers.mostActive.length > 0;

    sections.push(
      hadRawMovers
        ? "- 当日榜单主要由中小市值个股构成；本报告默认只展开大市值与市场风向标股票，因此未单列个股焦点。"
        : `- ${describeMoverGap(report)}`
    );
    return sections;
  }

  const spotlightStocks = buildSpotlightStocks(report);

  sections.push("- 以下个股动向默认仅展示大市值或市场风向标股票。", "");

  if (spotlightStocks.length > 0) {
    sections.push("### 个股焦点", "");
    sections.push("| 代码 | 名称 | 标签 | 涨跌幅 | 成交量 | 新闻线索 |");
    sections.push("| --- | --- | --- | ---: | ---: | --- |");
    sections.push(
      ...spotlightStocks.map(
        (stock) =>
          `| ${emphasize(stock.ticker)} | ${escapeCell(stock.name ?? "-")} | ${escapeCell(stock.roles.join(" / "))} | ${formatPct(stock.changePct)} | ${formatMaybeNumber(stock.volume)} | ${escapeCell(stock.newsTitles[0] ?? "无直接个股新闻，按价格表现观察")} |`
      ),
      ""
    );
  }

  if (topGainers.length > 0) {
    sections.push(...renderMoverTable("涨幅榜", topGainers), "");
  }
  if (topLosers.length > 0) {
    sections.push(...renderMoverTable("跌幅榜", topLosers), "");
  }
  if (mostActive.length > 0) {
    sections.push(...renderMoverTable("成交活跃", mostActive), "");
  }

  return sections;
}

function renderDriverTable(drivers: DriverSnapshot[], report: StandardMarketReport): string[] {
  return [
    "| 时间 | 来源 | 标题 | 关联解读 |",
    "| --- | --- | --- | --- |",
    ...drivers.map(
      (driver) =>
        `| ${escapeCell(driver.publishedAtEt ?? "-")} | ${escapeCell(driver.source)} | [${escapeCell(boldInstrumentMentions(driver.title, report))}](${driver.url}) | ${escapeCell(boldInstrumentMentions(driver.note ?? "关联：待补充", report))} |`
    )
  ];
}

function renderDriverBucket(
  title: string,
  drivers: DriverSnapshot[],
  emptyMessage: string,
  report: StandardMarketReport
): string[] {
  return drivers.length > 0
    ? [`### ${title}`, "", ...renderDriverTable(drivers, report)]
    : [`### ${title}`, "", `- ${emptyMessage}`];
}

function renderDrivers(report: StandardMarketReport): string[] {
  const { drivers } = report;

  if (drivers.length === 0) {
    return [
      "## 重要新闻与驱动",
      "",
      "- 当前只启用了免费 RSS 新闻源；如果当天没有命中与市场或板块高度相关的同日新闻，这一栏会留空。"
    ];
  }

  const grouped = new Map<DriverCategory, DriverSnapshot[]>([
    ["macro", []],
    ["sector", []],
    ["stock", []]
  ]);

  for (const driver of drivers) {
    if (driver.category === "stock" && !isFocusDriver(driver)) {
      continue;
    }

    grouped.get(driver.category)?.push(driver);
  }

  return [
    "## 重要新闻与驱动",
    "",
    ...renderDriverBucket("宏观", grouped.get("macro") ?? [], "当日未筛到高相关宏观新闻。", report),
    "",
    ...renderDriverBucket("板块", grouped.get("sector") ?? [], "当日未筛到高相关板块新闻。", report),
    "",
    ...renderDriverBucket("个股", grouped.get("stock") ?? [], "当日未筛到高相关个股新闻。", report)
  ];
}

function insertDataBlockAfterHeading(
  lines: string[],
  keywords: string[],
  block: string[]
): { inserted: boolean; lines: string[] } {
  const headingIndex = lines.findIndex((line) => {
    if (!/^\s{0,3}#{1,6}\s+/.test(line)) {
      return false;
    }

    return keywords.some((keyword) => line.includes(keyword));
  });

  if (headingIndex === -1) {
    return {
      inserted: false,
      lines
    };
  }

  return {
    inserted: true,
    lines: [...lines.slice(0, headingIndex + 1), "", ...block, ...lines.slice(headingIndex + 1)]
  };
}

function injectLongformTables(body: string, report: StandardMarketReport): string {
  const marketBlock = ["> 数据锚点：大盘", "", ...renderIndexTable(report), ""];
  const sectorBlock = ["> 数据锚点：板块", "", ...renderSectorTable(report), ""];

  const marketInjected = insertDataBlockAfterHeading(
    body.split("\n"),
    ["市场概览", "大盘", "指数"],
    marketBlock
  );
  const sectorInjected = insertDataBlockAfterHeading(
    marketInjected.lines,
    ["板块轮动", "板块", "行业"],
    sectorBlock
  );

  const prefix: string[] = [];

  if (!marketInjected.inserted) {
    prefix.push("### 大盘数据锚点", "", ...renderIndexTable(report), "");
  }

  if (!sectorInjected.inserted) {
    prefix.push("### 板块数据锚点", "", ...renderSectorTable(report), "");
  }

  return [...prefix, ...sectorInjected.lines].join("\n");
}

function renderHeadlineArticle(article: GeneratedArticle, report: StandardMarketReport): string[] {
  const title = boldInstrumentMentions(article.title.trim(), report);

  return ["### 标题提要", "", title];
}

function renderSocialArticle(article: GeneratedArticle, report: StandardMarketReport): string[] {
  return [
    "### 收盘简报",
    "",
    "#### 大盘数据锚点",
    "",
    ...renderIndexTable(report),
    "",
    "#### 简报正文",
    "",
    boldInstrumentMentions(article.body.trim(), report)
  ];
}

function renderLongformArticle(article: GeneratedArticle, report: StandardMarketReport): string[] {
  return [
    "### 收盘日报",
    "",
    injectLongformTables(boldInstrumentMentions(article.body.trim(), report), report)
  ];
}

function renderArticleByVariant(
  article: GeneratedArticle,
  report: StandardMarketReport
): string[] {
  switch (article.variant as ArticleVariant) {
    case "headline":
      return renderHeadlineArticle(article, report);
    case "social":
      return renderSocialArticle(article, report);
    case "longform":
      return renderLongformArticle(article, report);
    default:
      return [`## ${article.title}`, "", boldInstrumentMentions(article.body, report)];
  }
}

function renderArticles(articles: GeneratedArticleSet, report: StandardMarketReport): string[] {
  return articles.articles.flatMap((article, index) => [
    ...renderArticleByVariant(article, report),
    ...(index < articles.articles.length - 1 ? [""] : [])
  ]);
}

function renderMarkdown(report: {
  marketReport: StandardMarketReport;
  summary: StructuredSummary;
  articles: GeneratedArticleSet;
}): string {
  const { marketReport, summary, articles } = report;

  return [
    `# ${marketReport.tradeDate} 美股收盘日报`,
    "",
    "## 收盘快照",
    "",
    ...renderOverviewTable(marketReport, summary),
    "",
    "## 核心结论",
    "",
    ...summary.keyTakeaways.map((item) => `- ${boldInstrumentMentions(item, marketReport)}`),
    "",
    "## 数据看板",
    "",
    "### 指数概览",
    "",
    ...renderIndexTable(marketReport),
    "",
    ...renderCrossAssetSection(marketReport),
    "",
    ...renderMag7Section(marketReport),
    "",
    "### 市场宽度",
    "",
    ...renderBreadthTable(marketReport),
    "",
    "### 板块排行",
    "",
    ...renderSectorTable(marketReport),
    "",
    "### 板块与风格解读",
    "",
    `- 宽度解读：${boldInstrumentMentions(summary.breadthRead, marketReport)}`,
    `- 领涨主线：${boldInstrumentMentions(summary.leadershipRead, marketReport)}`,
    `- 风险偏好：${boldInstrumentMentions(summary.riskRead, marketReport)}`,
    `- 龙头异动：${boldInstrumentMentions(summary.topMoversNote, marketReport)}`,
    "",
    "### 观察清单",
    ...summary.watchList.map((item) => `- ${boldInstrumentMentions(item, marketReport)}`),
    "",
    ...renderMoversSection(marketReport),
    "",
    ...renderDrivers(marketReport),
    "",
    "## 生成稿件",
    "",
    ...renderArticles(articles, marketReport),
    ""
  ].join("\n");
}

export class LocalMarkdownPublisher implements Publisher {
  readonly name = "local-markdown";

  constructor(private readonly outputDir: string) {}

  async publish(report: {
    marketReport: StandardMarketReport;
    summary: StructuredSummary;
    articles: GeneratedArticleSet;
  }): Promise<PublisherResult> {
    const targetDir = resolve(this.outputDir);
    const filePath = resolve(targetDir, `${report.marketReport.tradeDate}-close-report.md`);

    await mkdir(targetDir, { recursive: true });
    await writeFile(filePath, renderMarkdown(report), "utf8");

    return {
      target: this.name,
      externalId: report.marketReport.tradeDate,
      url: filePath
    };
  }
}
