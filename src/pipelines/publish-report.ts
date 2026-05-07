import type { GeneratedArticleSet, StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";
import type { Publisher, PublisherResult } from "../domain/provider";

export async function publishReport(params: {
  publishers: Publisher[];
  marketReport: StandardMarketReport;
  summary: StructuredSummary;
  articles: GeneratedArticleSet;
}): Promise<PublisherResult[]> {
  const results: PublisherResult[] = [];

  for (const publisher of params.publishers) {
    results.push(
      await publisher.publish({
        marketReport: params.marketReport,
        summary: params.summary,
        articles: params.articles
      })
    );
  }

  return results;
}
