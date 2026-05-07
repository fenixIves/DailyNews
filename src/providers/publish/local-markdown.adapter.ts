import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { GeneratedArticleSet, StructuredSummary } from "../../domain/article";
import type { StandardMarketReport } from "../../domain/market-report";
import type { Publisher, PublisherResult } from "../../domain/provider";

function formatSigned(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatMaybeNumber(value?: number): string {
  return value === undefined ? "-" : value.toLocaleString("en-US");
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

function renderMovers(title: string, items: StandardMarketReport["movers"]["topGainers"]): string[] {
  if (items.length === 0) {
    return [`### ${title}`, "- 该交易日未拿到与报告日期严格匹配的 movers 数据。"];
  }

  return [
    `### ${title}`,
    ...items.map(
      (item) =>
        `- ${item.ticker}${item.name ? ` (${item.name})` : ""}：${formatPct(item.changePct)}，收盘 ${item.close?.toFixed(2) ?? "-"}，成交量 ${formatMaybeNumber(item.volume)}`
    )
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
    `- 交易日：${marketReport.tradeDate}`,
    `- 截止时间：${marketReport.asOfEt}`,
    `- 市场风格：${marketReport.signals.marketStyle}`,
    `- 领先板块：${marketReport.signals.leadingSector}`,
    `- 落后板块：${marketReport.signals.laggingSector}`,
    "",
    "## 结构化摘要",
    "",
    `- 市场情绪：${summary.marketMood}`,
    `- 宽度解读：${summary.breadthRead}`,
    `- 领涨主线：${summary.leadershipRead}`,
    `- 风险偏好：${summary.riskRead}`,
    `- 龙头异动：${summary.topMoversNote}`,
    "",
    "### 重点结论",
    ...summary.keyTakeaways.map((item) => `- ${item}`),
    "",
    "### 板块亮点",
    ...summary.sectorHighlights.map((item) => `- ${item}`),
    "",
    "### 观察清单",
    ...summary.watchList.map((item) => `- ${item}`),
    "",
    "## 指数概览",
    "",
    ...renderIndexTable(marketReport),
    "",
    "## 板块表现",
    "",
    ...renderSectorTable(marketReport),
    "",
    "## 市场宽度",
    "",
    `- 上涨家数：${marketReport.breadth.advancers}`,
    `- 下跌家数：${marketReport.breadth.decliners}`,
    `- 平盘家数：${marketReport.breadth.unchanged}`,
    `- 涨跌比：${marketReport.breadth.advanceDeclineRatio.toFixed(2)}`,
    `- 上涨成交量：${formatMaybeNumber(marketReport.breadth.upVolume)}`,
    `- 下跌成交量：${formatMaybeNumber(marketReport.breadth.downVolume)}`,
    "",
    "## 个股动向",
    "",
    ...renderMovers("涨幅榜", marketReport.movers.topGainers),
    "",
    ...renderMovers("跌幅榜", marketReport.movers.topLosers),
    "",
    ...renderMovers("成交活跃", marketReport.movers.mostActive),
    "",
    "## 可能驱动",
    "",
    ...(marketReport.drivers.length > 0
      ? marketReport.drivers.map((driver) => `- ${driver.title}｜${driver.source}｜${driver.url}`)
      : ["- 本次为本地验证样本，暂未附加新闻驱动。"]),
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
