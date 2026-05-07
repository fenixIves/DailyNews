import { OpenAiCompatibleAdapter } from "./openai-compatible";

export class DeepSeekAdapter extends OpenAiCompatibleAdapter {
  constructor(apiKey: string) {
    super({
      name: "deepseek",
      baseUrl: "https://api.deepseek.com",
      apiKey
    });
  }
}
