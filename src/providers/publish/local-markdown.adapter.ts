import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { GeneratedArticleSet, StructuredSummary } from "../../domain/article";
import type {
  DriverCategory,
  DriverSnapshot,
  MoverSnapshot,
  StandardMarketReport
} from "../../domain/market-report";
import type { Publisher, PublisherResult } from "../../domain/provider";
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
        `| ${item.label} (${item.symbol}) | ${item.close.toFixed(2)} | ${formatSigned(item.change)} | ${formatPct(item.changePct)} |`
    )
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
        `| ${sector.rank} | ${sector.name} | ${sector.ticker} | ${sector.close.toFixed(2)} | ${formatPct(sector.changePct)} |`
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
        `| ${item.ticker} | ${escapeCell(item.name ?? "-")} | ${item.close?.toFixed(2) ?? "-"} | ${formatPct(item.changePct)} | ${formatMaybeNumber(item.volume)} |`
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
  const hasAnyMovers =
    report.movers.topGainers.length > 0 ||
    report.movers.topLosers.length > 0 ||
    report.movers.mostActive.length > 0;

  if (!hasAnyMovers) {
    sections.push(`- ${describeMoverGap(report)}`);
    return sections;
  }

  const spotlightStocks = buildSpotlightStocks(report);

  if (spotlightStocks.length > 0) {
    sections.push("### 个股焦点", "");
    sections.push("| 代码 | 名称 | 标签 | 涨跌幅 | 成交量 | 新闻线索 |");
    sections.push("| --- | --- | --- | ---: | ---: | --- |");
    sections.push(
      ...spotlightStocks.map(
        (stock) =>
          `| ${stock.ticker} | ${escapeCell(stock.name ?? "-")} | ${escapeCell(stock.roles.join(" / "))} | ${formatPct(stock.changePct)} | ${formatMaybeNumber(stock.volume)} | ${escapeCell(stock.newsTitles[0] ?? "无直接个股新闻，按价格表现观察")} |`
      ),
      ""
    );
  }

  if (report.movers.topGainers.length > 0) {
    sections.push(...renderMoverTable("涨幅榜", report.movers.topGainers), "");
  }
  if (report.movers.topLosers.length > 0) {
    sections.push(...renderMoverTable("跌幅榜", report.movers.topLosers), "");
  }
  if (report.movers.mostActive.length > 0) {
    sections.push(...renderMoverTable("成交活跃", report.movers.mostActive), "");
  }

  return sections;
}

function renderDriverTable(drivers: DriverSnapshot[]): string[] {
  return [
    "| 时间 | 来源 | 标题 | 关联解读 |",
    "| --- | --- | --- | --- |",
    ...drivers.map(
      (driver) =>
        `| ${escapeCell(driver.publishedAtEt ?? "-")} | ${escapeCell(driver.source)} | [${escapeCell(driver.title)}](${driver.url}) | ${escapeCell(driver.note ?? "关联：待补充")} |`
    )
  ];
}

function renderDriverBucket(
  title: string,
  drivers: DriverSnapshot[],
  emptyMessage: string
): string[] {
  return drivers.length > 0
    ? [`### ${title}`, "", ...renderDriverTable(drivers)]
    : [`### ${title}`, "", `- ${emptyMessage}`];
}

function renderDrivers(drivers: DriverSnapshot[]): string[] {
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
    grouped.get(driver.category)?.push(driver);
  }

  return [
    "## 重要新闻与驱动",
    "",
    ...renderDriverBucket("宏观", grouped.get("macro") ?? [], "当日未筛到高相关宏观新闻。"),
    "",
    ...renderDriverBucket("板块", grouped.get("sector") ?? [], "当日未筛到高相关板块新闻。"),
    "",
    ...renderDriverBucket("个股", grouped.get("stock") ?? [], "当日未筛到高相关个股新闻。")
  ];
}

function renderArticles(articles: GeneratedArticleSet): string[] {
  return articles.articles.flatMap((article) => [
    `## ${article.title}`,
    "",
    article.body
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
    ...summary.keyTakeaways.map((item) => `- ${item}`),
    "",
    "## 数据看板",
    "",
    "### 指数概览",
    "",
    ...renderIndexTable(marketReport),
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
    `- 宽度解读：${summary.breadthRead}`,
    `- 领涨主线：${summary.leadershipRead}`,
    `- 风险偏好：${summary.riskRead}`,
    `- 龙头异动：${summary.topMoversNote}`,
    "",
    "### 观察清单",
    ...summary.watchList.map((item) => `- ${item}`),
    "",
    ...renderMoversSection(marketReport),
    "",
    ...renderDrivers(marketReport.drivers),
    "",
    "## 生成稿件",
    "",
    ...renderArticles(articles),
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
