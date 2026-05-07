import type { AppConfig } from "../../app/config";
import type { LlmProvider } from "../../domain/provider";
import { AnthropicAdapter } from "./anthropic.adapter";
import { DeepSeekAdapter } from "./deepseek.adapter";
import { GeminiAdapter } from "./gemini.adapter";
import { OpenAiAdapter } from "./openai.adapter";

export function createLlmProviderRegistry(config: AppConfig): Map<string, LlmProvider> {
  const registry = new Map<string, LlmProvider>();

  if (config.apiKeys.openai) {
    registry.set("openai", new OpenAiAdapter(config.apiKeys.openai));
  }
  if (config.apiKeys.deepseek) {
    registry.set("deepseek", new DeepSeekAdapter(config.apiKeys.deepseek));
  }
  if (config.apiKeys.gemini) {
    registry.set("gemini", new GeminiAdapter(config.apiKeys.gemini));
  }
  if (config.apiKeys.anthropic) {
    registry.set("anthropic", new AnthropicAdapter(config.apiKeys.anthropic));
  }

  return registry;
}
