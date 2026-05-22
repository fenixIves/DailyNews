import { loadConfig } from "../app/config";
import type { StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";
import type { MarketDataProvider, NewsProvider, Publisher } from "../domain/provider";
import { AlphaVantageMarketDataProvider } from "../providers/market/alpha-vantage.adapter";
import {
  FallbackMarketDataProvider,
  isPolygonSameDayPlanRestriction
} from "../providers/market/fallback.adapter";
import { PolygonMarketDataProvider } from "../providers/market/polygon.adapter";
import { SampleMarketDataProvider } from "../providers/market/sample.adapter";
import { RssNewsProvider } from "../providers/news/rss.adapter";
import { CmsPublisher } from "../providers/publish/cms.adapter";
import { EmailPublisher } from "../providers/publish/email.adapter";
import { FeishuPublisher } from "../providers/publish/feishu.adapter";
import { LocalMarkdownPublisher } from "../providers/publish/local-markdown.adapter";
import { NotionPublisher } from "../providers/publish/notion.adapter";
import { createLlmProviderRegistry } from "../providers/llm/registry";
import { LlmOrchestrator } from "../services/llm-orchestrator";
import { assertPublishingReadiness } from "../services/qa-validator";
import { UsageTracker } from "../services/usage-tracker";
import { buildArticleSet } from "./build-article";
import { buildStandardJson } from "./build-standard-json";
import { buildSummary } from "./build-summary";
import { publishReport } from "./publish-report";

function selectMarketProvider(): MarketDataProvider {
  const config = loadConfig();

  switch (config.marketData.provider) {
    case "sample":
      return new SampleMarketDataProvider(config.marketData.sampleReportFile);
    case "polygon":
      if (!config.apiKeys.polygon) {
        throw new Error("MARKET_DATA_PROVIDER=polygon requires POLYGON_API_KEY.");
      }

      if (config.apiKeys.alphaVantage) {
        return new FallbackMarketDataProvider(
          new PolygonMarketDataProvider(config.apiKeys.polygon, config.marketData.cacheDir),
          new AlphaVantageMarketDataProvider(
            config.apiKeys.alphaVantage,
            config.marketData.cacheDir,
            fetch,
            200,
            {
              enableMag7: config.marketData.alphaVantage.enableMag7
            }
          ),
          isPolygonSameDayPlanRestriction
        );
      }

      return new PolygonMarketDataProvider(config.apiKeys.polygon, config.marketData.cacheDir);
    case "alpha_vantage":
      if (!config.apiKeys.alphaVantage) {
        throw new Error("MARKET_DATA_PROVIDER=alpha_vantage requires ALPHA_VANTAGE_API_KEY.");
      }

      return new AlphaVantageMarketDataProvider(
        config.apiKeys.alphaVantage,
        config.marketData.cacheDir,
        fetch,
        200,
        {
          enableMag7: config.marketData.alphaVantage.enableMag7
        }
      );
  }
}

function selectNewsProviders(): NewsProvider[] {
  return [new RssNewsProvider()];
}

function selectPublishers(): Publisher[] {
  const config = loadConfig();
  const publishers: Publisher[] = [];

  if (config.publish.localMarkdownOutputDir) {
    publishers.push(new LocalMarkdownPublisher(config.publish.localMarkdownOutputDir));
  }
  if (config.publish.notionToken && config.publish.notionDatabaseId) {
    publishers.push(
      new NotionPublisher(config.publish.notionToken, config.publish.notionDatabaseId)
    );
  }
  if (config.publish.feishuAppId && config.publish.feishuAppSecret) {
    publishers.push(new FeishuPublisher(config.publish.feishuAppId, config.publish.feishuAppSecret));
  }
  if (config.publish.emailWebhookUrl) {
    publishers.push(new EmailPublisher(config.publish.emailWebhookUrl));
  }
  if (config.publish.cmsWebhookUrl) {
    publishers.push(new CmsPublisher(config.publish.cmsWebhookUrl));
  }

  return publishers;
}

export interface CloseReportRunResult {
  marketReport: StandardMarketReport;
  summary: StructuredSummary;
  articles: Awaited<ReturnType<typeof buildArticleSet>>;
  publishResults: Awaited<ReturnType<typeof publishReport>>;
  usage: ReturnType<UsageTracker["summarize"]>;
}

export async function runCloseReport(dateEt: string): Promise<CloseReportRunResult> {
  const config = loadConfig();
  const usageTracker = new UsageTracker();
  const llmRegistry = createLlmProviderRegistry(config);

  if (llmRegistry.size === 0) {
    throw new Error(
      "No LLM provider configured. Set OPENAI_API_KEY, DEEPSEEK_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY."
    );
  }

  const orchestrator = new LlmOrchestrator(llmRegistry, usageTracker);

  const marketProvider = selectMarketProvider();
  const rawReport = await marketProvider.getCloseReport(dateEt);
  const normalizedReport = buildStandardJson(rawReport);

  for (const provider of selectNewsProviders()) {
    normalizedReport.drivers.push(...(await provider.findDrivers(normalizedReport)));
  }

  assertPublishingReadiness(normalizedReport);

  const summary = await buildSummary({
    route: config.modelRoutes.summary,
    orchestrator,
    report: normalizedReport
  });

  const articles = await buildArticleSet({
    route: config.modelRoutes.article,
    orchestrator,
    report: normalizedReport,
    summary
  });

  const publishResults = await publishReport({
    publishers: selectPublishers(),
    marketReport: normalizedReport,
    summary,
    articles
  });

  return {
    marketReport: normalizedReport,
    summary,
    articles,
    publishResults,
    usage: usageTracker.summarize()
  };
}

if (require.main === module) {
  const dateEt = process.argv[2];

  if (!dateEt) {
    throw new Error("Usage: npm run run:close-report -- YYYY-MM-DD");
  }

  runCloseReport(dateEt)
    .then((result) => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${String(error)}\n`);
      process.exitCode = 1;
    });
}
