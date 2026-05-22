import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { GeneratedArticleSet, StructuredSummary } from "../src/domain/article";
import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { SampleMarketDataProvider } from "../src/providers/market/sample.adapter";
import { LocalMarkdownPublisher } from "../src/providers/publish/local-markdown.adapter";

const summary: StructuredSummary = {
  marketMood: "风险偏好回暖，成长板块领涨。",
  keyTakeaways: [
    "纳指和罗素 2000 领涨，风险资产表现偏强。",
    "科技与可选消费板块居前，防御型板块承压。",
    "VIX 回落，显示尾盘风险溢价进一步压缩。"
  ],
  breadthRead: "上涨家数明显多于下跌家数，市场宽度健康。",
  leadershipRead: "科技、可选消费和金融形成主要进攻主线。",
  riskRead: "波动率回落配合成长股走强，风险偏好偏正面。",
  sectorHighlights: [
    "科技板块继续承担指数上行的核心动能。",
    "地产和能源拖累相对明显，资金偏向成长而非防御。"
  ],
  topMoversNote: "活跃龙头集中在 AI 与高贝塔成长方向。",
  watchList: [
    "关注科技龙头能否延续放量上攻。",
    "观察防御板块是否继续被资金边际减配。"
  ]
};

const articles: GeneratedArticleSet = {
  tradeDate: "2026-05-06",
  articles: [
    {
      variant: "headline",
      title: "科技领涨带动美股收高",
      body: "科技领涨带动美股收高"
    },
    {
      variant: "social",
      title: "2026-05-06 美股收盘简报",
      body: "IXIC 领涨，XLK 继续扩散，GLD 偏强而 IBIT 保持弹性，市场风险偏好回暖。"
    },
    {
      variant: "longform",
      title: "2026-05-06 美股收盘日报",
      body: [
        "### 市场概览",
        "IXIC 与 SPX 同步走强，VIX 回落，风险资产表现偏强。",
        "",
        "### 板块轮动",
        "XLK 与 XLY 继续领涨，成长风格重新占优。",
        "",
        "### 个股与新闻",
        "NVDA 放量走高，成为当天最值得跟踪的焦点个股。",
        "",
        "### 后续观察",
        "关注 GLD 与 IBIT 的强势能否延续。"
      ].join("\n")
    }
  ]
};

describe("LocalMarkdownPublisher", () => {
  let outputDir: string | undefined;

  afterEach(async () => {
    if (outputDir) {
      await rm(outputDir, { recursive: true, force: true });
      outputDir = undefined;
    }
  });

  it("writes a markdown report to disk", async () => {
    outputDir = await mkdtemp(join(tmpdir(), "dailynews-markdown-"));

    const provider = new SampleMarketDataProvider();
    const marketReport = buildStandardJson(await provider.getCloseReport("2026-05-06"));
    marketReport.drivers.push({
      category: "macro",
      title: "Wall Street steadies as investors parse Fed rate outlook",
      source: "Nasdaq",
      url: "https://www.nasdaq.com/articles/fed-rate-outlook",
      publishedAtEt: "2026-05-06 13:10:00 US/Eastern",
      note: "关联：大盘 / 利率"
    });
    marketReport.drivers.push({
      category: "sector",
      title: "S&P 500 climbs as chip stocks rally on AI optimism",
      source: "Nasdaq",
      url: "https://www.nasdaq.com/articles/sp500-chip-stocks",
      publishedAtEt: "2026-05-06 15:45:00 US/Eastern",
      note: "关联：大盘 / AI/半导体 / Technology"
    });
    marketReport.drivers.push({
      category: "stock",
      title: "NVIDIA stock jumps after AI server demand outlook improves",
      source: "Nasdaq",
      url: "https://www.nasdaq.com/articles/nvidia-stock-ai-demand",
      publishedAtEt: "2026-05-06 15:20:00 US/Eastern",
      note: "关联：NVDA / AI/半导体 / Technology"
    });
    const publisher = new LocalMarkdownPublisher(outputDir);
    const result = await publisher.publish({
      marketReport,
      summary,
      articles
    });

    expect(result.target).toBe("local-markdown");
    expect(result.url).toBeDefined();

    const content = await readFile(result.url!, "utf8");
    expect(content).toContain("# 2026-05-06 美股收盘日报");
    expect(content).toContain("## 收盘快照");
    expect(content).toContain("## 数据看板");
    expect(content).toContain("### 跨资产观察");
    expect(content).toContain("### 美股七姐妹");
    expect(content).toContain("Gold (GLD proxy)");
    expect(content).toContain("跨资产解读：跨资产方面");
    expect(content).toContain("Apple");
    expect(content).toContain("**AAPL**");
    expect(content).toContain("**TSLA**");
    expect(content).toContain("### 个股焦点");
    expect(content).toContain("以下个股动向默认仅展示大市值或市场风向标股票");
    expect(content).toContain("## 重要新闻与驱动");
    expect(content).toContain("### 宏观");
    expect(content).toContain("### 板块");
    expect(content).toContain("### 个股");
    expect(content).toContain("NVDA");
    expect(content).toContain("**S&P 500** climbs as chip stocks rally on AI optimism");
    expect(content).toContain("NVIDIA stock jumps after AI server demand outlook improves");
    expect(content).toContain("## 生成稿件");
    expect(content).toContain("### 收盘简报");
    expect(content).toContain("#### 大盘数据锚点");
    expect(content).toContain("### 收盘日报");
    expect(content).toContain("> 数据锚点：大盘");
    expect(content).toContain("> 数据锚点：板块");
    expect(content).toContain("**IXIC**");
    expect(content).toContain("**XLK**");
    expect(content).toContain("**GLD**");
    expect(content).toContain("**IBIT**");
    expect(content).toContain("**NVDA**");
    expect(content).not.toContain("**PLTR** | Palantir");
  });
});
