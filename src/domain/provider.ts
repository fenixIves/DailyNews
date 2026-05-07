import type { GeneratedArticleSet, StructuredSummary } from "./article";
import type { DriverSnapshot, StandardMarketReport } from "./market-report";

export type ModelId = `${string}:${string}`;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  latencyMs?: number;
}

export interface StructuredRequest<T> {
  model: ModelId;
  systemPrompt: string;
  userInput: unknown;
  schema: object;
  temperature?: number;
  timeoutMs?: number;
  metadata?: Record<string, string>;
}

export interface TextRequest {
  model: ModelId;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  metadata?: Record<string, string>;
}

export interface StructuredResult<T> {
  data: T;
  rawText?: string;
  usage: Usage;
  provider: string;
  model: string;
}

export interface TextResult {
  text: string;
  usage: Usage;
  provider: string;
  model: string;
}

export interface LlmProvider {
  readonly name: string;
  supportsStructuredOutput(): boolean;
  supportsWebSearch(): boolean;
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
  generateText(req: TextRequest): Promise<TextResult>;
}

export interface MarketDataProvider {
  readonly name: string;
  getCloseReport(dateEt: string): Promise<StandardMarketReport>;
}

export interface NewsProvider {
  readonly name: string;
  findDrivers(report: StandardMarketReport): Promise<DriverSnapshot[]>;
}

export interface PublisherResult {
  target: string;
  externalId?: string;
  url?: string;
}

export interface Publisher {
  readonly name: string;
  publish(report: {
    marketReport: StandardMarketReport;
    summary: StructuredSummary;
    articles: GeneratedArticleSet;
  }): Promise<PublisherResult>;
}

export interface ModelRoute {
  primary: ModelId;
  fallbacks: ModelId[];
}
