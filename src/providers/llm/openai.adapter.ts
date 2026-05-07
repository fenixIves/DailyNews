import type {
  LlmProvider,
  StructuredRequest,
  StructuredResult,
  TextRequest,
  TextResult,
  Usage
} from "../../domain/provider";
import { getVendorModelName } from "../../services/fallback-router";

interface OpenAiResponsesResponse {
  output_text?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
}

export class OpenAiAdapter implements LlmProvider {
  readonly name = "openai";

  constructor(private readonly apiKey: string, private readonly baseUrl = "https://api.openai.com/v1") {}

  supportsStructuredOutput(): boolean {
    return true;
  }

  supportsWebSearch(): boolean {
    return true;
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const data = await this.callResponsesApi({
      model: getVendorModelName(req.model),
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: req.systemPrompt }]
        },
        {
          role: "user",
          content: [{ type: "input_text", text: JSON.stringify(req.userInput) }]
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "structured_summary",
          schema: req.schema
        }
      }
    });

    return {
      data: JSON.parse(data.output_text ?? "{}") as T,
      rawText: data.output_text,
      usage: this.mapUsage(data.usage),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  async generateText(req: TextRequest): Promise<TextResult> {
    const data = await this.callResponsesApi({
      model: getVendorModelName(req.model),
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: req.systemPrompt }]
        },
        {
          role: "user",
          content: [{ type: "input_text", text: req.userPrompt }]
        }
      ]
    });

    return {
      text: data.output_text ?? "",
      usage: this.mapUsage(data.usage),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  private async callResponsesApi(payload: Record<string, unknown>): Promise<OpenAiResponsesResponse> {
    const response = await fetch(`${this.baseUrl}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`OpenAI request failed with ${response.status}`);
    }

    return (await response.json()) as OpenAiResponsesResponse;
  }

  private mapUsage(usage?: OpenAiResponsesResponse["usage"]): Usage {
    return {
      inputTokens: usage?.input_tokens ?? 0,
      outputTokens: usage?.output_tokens ?? 0,
      totalTokens: usage?.total_tokens
    };
  }
}
