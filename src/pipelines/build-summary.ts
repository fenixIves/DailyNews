import type { StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";
import type { ModelRoute } from "../domain/provider";
import { STRUCTURED_SUMMARY_SYSTEM_PROMPT } from "../prompts/structured-summary";
import { StructuredSummarySchema } from "../schemas/summary.schema";
import { buildCrossAssetBrief, buildCrossAssetHighlights } from "../services/cross-asset-brief";
import { LlmOrchestrator } from "../services/llm-orchestrator";
import { buildMarketStructureHints } from "../services/market-structure-hints";
import { validateSummary } from "../services/qa-validator";

const STRUCTURED_SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    marketMood: { type: "string" },
    keyTakeaways: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    breadthRead: { type: "string" },
    leadershipRead: { type: "string" },
    riskRead: { type: "string" },
    sectorHighlights: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 },
    topMoversNote: { type: "string" },
    watchList: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 }
  },
  required: [
    "marketMood",
    "keyTakeaways",
    "breadthRead",
    "leadershipRead",
    "riskRead",
    "sectorHighlights",
    "topMoversNote",
    "watchList"
  ],
  additionalProperties: false
};

export async function buildSummary(params: {
  route: ModelRoute;
  orchestrator: LlmOrchestrator;
  report: StandardMarketReport;
}): Promise<StructuredSummary> {
  const result = await params.orchestrator.structured<StructuredSummary>("build-summary", params.route, {
    systemPrompt: STRUCTURED_SUMMARY_SYSTEM_PROMPT,
    userInput: {
      report: params.report,
      summaryHints: {
        crossAssetBrief: buildCrossAssetBrief(params.report),
        crossAssetHighlights: buildCrossAssetHighlights(params.report),
        marketStructureHints: buildMarketStructureHints(params.report)
      }
    },
    schema: STRUCTURED_SUMMARY_JSON_SCHEMA,
    temperature: 0.2
  });

  const parsed = StructuredSummarySchema.parse(result.data);
  return validateSummary(parsed);
}
