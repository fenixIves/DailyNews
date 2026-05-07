import type {
  LlmProvider,
  StructuredRequest,
  StructuredResult,
  TextRequest,
  TextResult,
  Usage
} from "../../domain/provider";
import { getVendorModelName } from "../../services/fallback-router";

interface AnthropicResponse {
  content?: Array<{ type?: string; text?: string }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export class AnthropicAdapter implements LlmProvider {
  readonly name = "anthropic";

  constructor(private readonly apiKey: string, private readonly baseUrl = "https://api.anthropic.com/v1") {}

  supportsStructuredOutput(): boolean {
    return true;
  }

  supportsWebSearch(): boolean {
    return false;
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const response = await this.createMessage({
      model: getVendorModelName(req.model),
      system: req.systemPrompt,
      messages: [
        {
          role: "user",
          content: [
            "Return valid JSON only.",
            "JSON schema:",
            JSON.stringify(req.schema),
            "Input payload:",
            JSON.stringify(req.userInput)
          ].join("\n")
        }
      ],
      max_tokens: 1600,
      temperature: req.temperature ?? 0.2
    });

    const text = this.extractText(response);

    return {
      data: JSON.parse(text) as T,
      rawText: text,
      usage: this.mapUsage(response.usage),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  async generateText(req: TextRequest): Promise<TextResult> {
    const response = await this.createMessage({
      model: getVendorModelName(req.model),
      system: req.systemPrompt,
      messages: [{ role: "user", content: req.userPrompt }],
      max_tokens: 1800,
      temperature: req.temperature ?? 0.4
    });

    return {
      text: this.extractText(response),
      usage: this.mapUsage(response.usage),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  private async createMessage(payload: Record<string, unknown>): Promise<AnthropicResponse> {
    const response = await fetch(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Anthropic request failed with ${response.status}`);
    }

    return (await response.json()) as AnthropicResponse;
  }

  private extractText(response: AnthropicResponse): string {
    const text = response.content?.map((item) => item.text ?? "").join("").trim();
    if (!text) {
      throw new Error("Anthropic returned empty content.");
    }
    return text;
  }

  private mapUsage(usage?: AnthropicResponse["usage"]): Usage {
    return {
      inputTokens: usage?.input_tokens ?? 0,
      outputTokens: usage?.output_tokens ?? 0,
      totalTokens: (usage?.input_tokens ?? 0) + (usage?.output_tokens ?? 0)
    };
  }
}
