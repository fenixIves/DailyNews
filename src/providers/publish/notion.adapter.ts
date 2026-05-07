import type { Publisher, PublisherResult } from "../../domain/provider";
import type { GeneratedArticleSet, StructuredSummary } from "../../domain/article";
import type { StandardMarketReport } from "../../domain/market-report";

export class NotionPublisher implements Publisher {
  readonly name = "notion";

  constructor(
    private readonly token: string,
    private readonly databaseId: string
  ) {}

  async publish(report: {
    marketReport: StandardMarketReport;
    summary: StructuredSummary;
    articles: GeneratedArticleSet;
  }): Promise<PublisherResult> {
    void this.token;
    void this.databaseId;
    return {
      target: this.name,
      externalId: report.marketReport.tradeDate
    };
  }
}
