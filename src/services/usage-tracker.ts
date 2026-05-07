import type { Usage } from "../domain/provider";

export class UsageTracker {
  private readonly entries: Usage[] = [];

  add(usage: Usage): void {
    this.entries.push(usage);
  }

  summarize(): Usage {
    return this.entries.reduce<Usage>(
      (accumulator, item) => ({
        inputTokens: accumulator.inputTokens + item.inputTokens,
        outputTokens: accumulator.outputTokens + item.outputTokens,
        totalTokens:
          (accumulator.totalTokens ?? 0) +
          (item.totalTokens ?? item.inputTokens + item.outputTokens),
        estimatedCostUsd:
          (accumulator.estimatedCostUsd ?? 0) + (item.estimatedCostUsd ?? 0),
        latencyMs: (accumulator.latencyMs ?? 0) + (item.latencyMs ?? 0)
      }),
      {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: 0
      }
    );
  }
}
