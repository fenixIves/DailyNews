import type {
  LlmProvider,
  StructuredRequest,
  StructuredResult,
  TextRequest,
  TextResult,
  Usage
} from "../../domain/provider";
import { getVendorModelName } from "../../services/fallback-router";

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export class GeminiAdapter implements LlmProvider {
  readonly name = "gemini";

  constructor(private readonly apiKey: string, private readonly baseUrl = "https://generativelanguage.googleapis.com/v1beta") {}

  supportsStructuredOutput(): boolean {
    return true;
  }

  supportsWebSearch(): boolean {
    return false;
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const data = await this.generateContent({
      model: getVendorModelName(req.model),
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [req.systemPrompt, JSON.stringify(req.userInput)].join("\n\n")
            }
          ]
        }
      ],
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        responseMimeType: "application/json",
        responseSchema: req.schema
      }
    });

    const text = this.extractText(data);

    return {
      data: JSON.parse(text) as T,
      rawText: text,
      usage: this.mapUsage(data.usageMetadata),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  async generateText(req: TextRequest): Promise<TextResult> {
    const data = await this.generateContent({
      model: getVendorModelName(req.model),
      contents: [
        {
          role: "user",
          parts: [{ text: [req.systemPrompt, req.userPrompt].join("\n\n") }]
        }
      ],
      generationConfig: {
        temperature: req.temperature ?? 0.4
      }
    });

    return {
      text: this.extractText(data),
      usage: this.mapUsage(data.usageMetadata),
      provider: this.name,
      model: getVendorModelName(req.model)
    };
  }

  private async generateContent(payload: Record<string, unknown>): Promise<GeminiResponse> {
    const model = payload.model as string;
    const response = await fetch(
      `${this.baseUrl}/models/${model}:generateContent?key=${this.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: payload.contents,
          generationConfig: payload.generationConfig
        })
      }
    );

    if (!response.ok) {
      throw new Error(`Gemini request failed with ${response.status}`);
    }

    return (await response.json()) as GeminiResponse;
  }

  private extractText(response: GeminiResponse): string {
    const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    if (!text) {
      throw new Error("Gemini returned empty content.");
    }
    return text;
  }

  private mapUsage(usage?: GeminiResponse["usageMetadata"]): Usage {
    return {
      inputTokens: usage?.promptTokenCount ?? 0,
      outputTokens: usage?.candidatesTokenCount ?? 0,
      totalTokens: usage?.totalTokenCount
    };
  }
}
