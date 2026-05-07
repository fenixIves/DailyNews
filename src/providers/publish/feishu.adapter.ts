import type { Publisher, PublisherResult } from "../../domain/provider";
import type { GeneratedArticleSet, StructuredSummary } from "../../domain/article";
import type { StandardMarketReport } from "../../domain/market-report";

export class FeishuPublisher implements Publisher {
  readonly name = "feishu";

  constructor(
    private readonly appId: string,
    private readonly appSecret: string
  ) {}

  async publish(report: {
    marketReport: StandardMarketReport;
    summary: StructuredSummary;
    articles: GeneratedArticleSet;
  }): Promise<PublisherResult> {
    void this.appId;
    void this.appSecret;
    return {
      target: this.name,
      externalId: report.marketReport.tradeDate
    };
  }
}
