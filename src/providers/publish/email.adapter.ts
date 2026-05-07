import type { Publisher, PublisherResult } from "../../domain/provider";
import type { GeneratedArticleSet, StructuredSummary } from "../../domain/article";
import type { StandardMarketReport } from "../../domain/market-report";

export class EmailPublisher implements Publisher {
  readonly name = "email";

  constructor(private readonly webhookUrl: string) {}

  async publish(report: {
    marketReport: StandardMarketReport;
    summary: StructuredSummary;
    articles: GeneratedArticleSet;
  }): Promise<PublisherResult> {
    void this.webhookUrl;
    return {
      target: this.name,
      externalId: report.marketReport.tradeDate
    };
  }
}
