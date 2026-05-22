import type { GeneratedArticleSet, StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";
import type { ModelRoute } from "../domain/provider";
import { CN_LONGFORM_SYSTEM_PROMPT } from "../prompts/cn-longform";
import { CN_SOCIAL_SYSTEM_PROMPT } from "../prompts/cn-social-post";
import { buildCrossAssetBrief, buildCrossAssetHighlights } from "../services/cross-asset-brief";
import { LlmOrchestrator } from "../services/llm-orchestrator";
import { buildMarketStructureHints } from "../services/market-structure-hints";
import { validateArticleSet } from "../services/qa-validator";
import { buildSpotlightStocks } from "../services/stock-spotlight";

function buildArticleContext(report: StandardMarketReport, summary: StructuredSummary): string {
  return JSON.stringify(
    {
      report,
      summary,
      articleHints: {
        spotlightStocks: buildSpotlightStocks(report),
        driverCategories: [...new Set(report.drivers.map((driver) => driver.category))],
        crossAssetBrief: buildCrossAssetBrief(report),
        crossAssetHighlights: buildCrossAssetHighlights(report),
        marketStructureHints: buildMarketStructureHints(report)
      }
    },
    null,
    2
  );
}

export async function buildArticleSet(params: {
  route: ModelRoute;
  orchestrator: LlmOrchestrator;
  report: StandardMarketReport;
  summary: StructuredSummary;
}): Promise<GeneratedArticleSet> {
  const context = buildArticleContext(params.report, params.summary);

  const [headline, social, longform] = await Promise.all([
    params.orchestrator.text("build-headline", params.route, {
      systemPrompt: "你是一位中文财经标题编辑。输出一行标题，不要换行，不要加引号。",
      userPrompt: context,
      temperature: 0.3
    }),
    params.orchestrator.text("build-social", params.route, {
      systemPrompt: CN_SOCIAL_SYSTEM_PROMPT,
      userPrompt: context,
      temperature: 0.4
    }),
    params.orchestrator.text("build-longform", params.route, {
      systemPrompt: CN_LONGFORM_SYSTEM_PROMPT,
      userPrompt: context,
      temperature: 0.4
    })
  ]);

  return validateArticleSet({
    tradeDate: params.report.tradeDate,
    articles: [
      {
        variant: "headline",
        title: headline.text.trim(),
        body: headline.text.trim()
      },
      {
        variant: "social",
        title: `${params.report.tradeDate} 美股收盘简报`,
        body: social.text.trim()
      },
      {
        variant: "longform",
        title: `${params.report.tradeDate} 美股收盘日报`,
        body: longform.text.trim()
      }
    ]
  });
}
