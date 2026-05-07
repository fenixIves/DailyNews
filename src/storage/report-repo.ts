import type { GeneratedArticleSet, StructuredSummary } from "../domain/article";
import type { StandardMarketReport } from "../domain/market-report";

export interface StoredReport {
  marketReport: StandardMarketReport;
  summary: StructuredSummary;
  articles: GeneratedArticleSet;
}

export class InMemoryReportRepository {
  private readonly reports = new Map<string, StoredReport>();

  save(report: StoredReport): void {
    this.reports.set(report.marketReport.tradeDate, report);
  }

  get(tradeDate: string): StoredReport | undefined {
    return this.reports.get(tradeDate);
  }
}
