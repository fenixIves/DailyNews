import type {
  LlmProvider,
  StructuredRequest,
  StructuredResult,
  TextRequest,
  TextResult,
  Usage
} from "../../domain/provider";
import { getVendorModelName } from "../../services/fallback-router";

interface OpenAiCompatibleConfig {
  name: string;
  baseUrl: string;
  apiKey: string;
}

interface ChatCompletionsResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export class OpenAiCompatibleAdapter implements LlmProvider {
  readonly name: string;

  constructor(private readonly config: OpenAiCompatibleConfig) {
    this.name = config.name;
  }

  supportsStructuredOutput(): boolean {
    return true;
  }

  supportsWebSearch(): boolean {
    return false;
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const content = await this.createCompletion({
      model: getVendorModelName(req.model),
      messages: [
        { role: "system", content: req.systemPrompt },
        {
          role: "user",
          content: [
            "Return valid JSON only.",
            "The JSON must match this schema:",
            JSON.stringify(req.schema),
            "Input payload:",
            JSON.stringify(req.userInput)
          ].join("\n")
        }
      ],
      temperature: req.temperature ?? 0.2,
      response_format: { type: "json_object" }
    });

    return {
      data: JSON.parse(content.text) as T,
      rawText: content.text,
      usage: content.usage,
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  async generateText(req: TextRequest): Promise<TextResult> {
    const content = await this.createCompletion({
      model: getVendorModelName(req.model),
      messages: [
        { role: "system", content: req.systemPrompt },
        { role: "user", content: req.userPrompt }
      ],
      temperature: req.temperature ?? 0.4
    });

    return {
      text: content.text,
      usage: content.usage,
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  protected async createCompletion(payload: Record<string, unknown>): Promise<{
    text: string;
    usage: Usage;
  }> {
    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`${this.name} request failed with ${response.status}`);
    }

    const data = (await response.json()) as ChatCompletionsResponse;
    const text = data.choices?.[0]?.message?.content?.trim();

    if (!text) {
      throw new Error(`${this.name} returned empty content.`);
    }

    return {
      text,
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens
      }
    };
  }
}
