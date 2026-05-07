import type {
  LlmProvider,
  ModelId,
  ModelRoute,
  StructuredRequest,
  StructuredResult,
  TextRequest,
  TextResult,
  Usage
} from "../domain/provider";
import { logger } from "../utils/logger";
import { withRetry } from "../utils/retry";
import { getCandidateModels, getProviderKey } from "./fallback-router";
import { UsageTracker } from "./usage-tracker";

export class LlmOrchestrator {
  constructor(
    private readonly providers: Map<string, LlmProvider>,
    private readonly usageTracker: UsageTracker
  ) {}

  async structured<T>(
    task: string,
    route: ModelRoute,
    request: Omit<StructuredRequest<T>, "model"> & { model?: ModelId }
  ): Promise<StructuredResult<T>> {
    const candidates = getCandidateModels(route, request.model);
    return this.tryCandidates(task, candidates, (provider, model) =>
      withRetry(
        () =>
          provider.generateStructured<T>({
            ...request,
            model
          }),
        { retries: 1 }
      )
    );
  }

  async text(
    task: string,
    route: ModelRoute,
    request: Omit<TextRequest, "model"> & { model?: ModelId }
  ): Promise<TextResult> {
    const candidates = getCandidateModels(route, request.model);
    return this.tryCandidates(task, candidates, (provider, model) =>
      withRetry(
        () =>
          provider.generateText({
            ...request,
            model
          }),
        { retries: 1 }
      )
    );
  }

  private async tryCandidates<T>(
    task: string,
    candidates: ModelId[],
    runner: (provider: LlmProvider, model: ModelId) => Promise<T & { usage: unknown }>
  ): Promise<T> {
    let lastError: unknown;

    for (const model of candidates) {
      const provider = this.providers.get(getProviderKey(model));
      if (!provider) {
        lastError = new Error(`Missing provider adapter for ${model}`);
        continue;
      }

      try {
        logger.info({ task, provider: provider.name, model }, "Running LLM task");
        const result = await runner(provider, model);
        if ("usage" in result) {
          this.usageTracker.add(result.usage as Usage);
        }
        return result;
      } catch (error) {
        lastError = error;
        logger.warn({ task, provider: provider.name, model, error }, "LLM provider failed");
      }
    }

    throw lastError;
  }
}
