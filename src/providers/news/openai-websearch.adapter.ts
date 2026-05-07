import type { NewsProvider } from "../../domain/provider";
import type { DriverSnapshot, StandardMarketReport } from "../../domain/market-report";

export class OpenAiWebSearchNewsProvider implements NewsProvider {
  readonly name = "openai-websearch";

  constructor(private readonly apiKey: string) {}

  async findDrivers(report: StandardMarketReport): Promise<DriverSnapshot[]> {
    void report;
    void this.apiKey;
    throw new Error(
      "OpenAI web search adapter is intentionally isolated in the news layer and can be added later."
    );
  }
}
