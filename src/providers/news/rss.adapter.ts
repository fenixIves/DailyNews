import type { NewsProvider } from "../../domain/provider";
import type { DriverSnapshot, StandardMarketReport } from "../../domain/market-report";

export class RssNewsProvider implements NewsProvider {
  readonly name = "rss";

  async findDrivers(_report: StandardMarketReport): Promise<DriverSnapshot[]> {
    return [];
  }
}
