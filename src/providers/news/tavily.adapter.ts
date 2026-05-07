import type { NewsProvider } from "../../domain/provider";
import type { DriverSnapshot, StandardMarketReport } from "../../domain/market-report";

export class TavilyNewsProvider implements NewsProvider {
  readonly name = "tavily";

  constructor(private readonly apiKey: string) {}

  async findDrivers(report: StandardMarketReport): Promise<DriverSnapshot[]> {
    void report;
    void this.apiKey;
    throw new Error("Tavily adapter is scaffolded but not implemented yet.");
  }
}
