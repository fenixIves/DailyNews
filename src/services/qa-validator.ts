import type { GeneratedArticleSet, StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";
import { GeneratedArticleSetSchema } from "../schemas/article.schema";
import { StandardMarketReportSchema } from "../schemas/market-report.schema";
import { StructuredSummarySchema } from "../schemas/summary.schema";

export function validateMarketReport(report: StandardMarketReport): StandardMarketReport {
  return StandardMarketReportSchema.parse(report);
}

export function validateSummary(summary: StructuredSummary): StructuredSummary {
  return StructuredSummarySchema.parse(summary);
}

export function validateArticleSet(articles: GeneratedArticleSet): GeneratedArticleSet {
  return GeneratedArticleSetSchema.parse(articles);
}

export function assertPublishingReadiness(report: StandardMarketReport): void {
  if (report.sectorEtfs.length < 11) {
    throw new Error("Publishing blocked: expected all 11 sector ETF snapshots.");
  }

  if (report.breadth.advancers + report.breadth.decliners <= 0) {
    throw new Error("Publishing blocked: invalid market breadth values.");
  }
}
