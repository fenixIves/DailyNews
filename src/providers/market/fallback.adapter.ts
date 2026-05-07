import type { StandardMarketReport } from "../../domain/market-report";
import type { MarketDataProvider } from "../../domain/provider";
import { logger } from "../../utils/logger";

export function isPolygonSameDayPlanRestriction(error: unknown): boolean {
  const message = String(error);

  return (
    message.includes("NOT_AUTHORIZED") &&
    message.includes("Attempted to request today's data before end of day")
  );
}

export class FallbackMarketDataProvider implements MarketDataProvider {
  readonly name: string;

  constructor(
    private readonly primary: MarketDataProvider,
    private readonly secondary: MarketDataProvider,
    private readonly shouldFallback: (error: unknown) => boolean
  ) {
    this.name = `${primary.name}-fallback-to-${secondary.name}`;
  }

  async getCloseReport(dateEt: string): Promise<StandardMarketReport> {
    try {
      return await this.primary.getCloseReport(dateEt);
    } catch (error) {
      if (!this.shouldFallback(error)) {
        throw error;
      }

      logger.warn(
        {
          tradeDate: dateEt,
          primary: this.primary.name,
          secondary: this.secondary.name,
          error: String(error)
        },
        "Falling back to secondary market data provider"
      );

      return this.secondary.getCloseReport(dateEt);
    }
  }
}
