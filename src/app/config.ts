import "dotenv/config";

import { z } from "zod";

import type { ModelRoute } from "../domain/provider";

const EnvSchema = z.object({
  APP_PORT: z.string().default("3000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MARKET_TIMEZONE: z.string().default("America/New_York"),
  MARKET_CLOSE_GRACE_MINUTES: z.string().default("20"),
  MARKET_DATA_PROVIDER: z.enum(["sample", "polygon", "alpha_vantage"]).default("sample"),
  MARKET_DATA_CACHE_DIR: z.string().optional(),
  ALPHA_VANTAGE_PLAN: z.enum(["free", "premium"]).default("free"),
  ALPHA_VANTAGE_ENABLE_MAG7: z.string().optional(),
  SAMPLE_REPORT_FILE: z.string().optional(),
  SUMMARY_MODEL: z.string().default("openai:gpt-5.4-mini"),
  ARTICLE_MODEL: z.string().default("openai:gpt-5.5"),
  FALLBACK_SUMMARY_MODELS: z.string().default("deepseek:deepseek-chat,gemini:gemini-2.5-flash"),
  FALLBACK_ARTICLE_MODELS: z.string().default(
    "anthropic:claude-3-7-sonnet-latest,deepseek:deepseek-chat"
  ),
  OPENAI_API_KEY: z.string().optional(),
  DEEPSEEK_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  POLYGON_API_KEY: z.string().optional(),
  ALPHA_VANTAGE_API_KEY: z.string().optional(),
  TAVILY_API_KEY: z.string().optional(),
  NOTION_TOKEN: z.string().optional(),
  NOTION_DATABASE_ID: z.string().optional(),
  FEISHU_APP_ID: z.string().optional(),
  FEISHU_APP_SECRET: z.string().optional(),
  LOCAL_MARKDOWN_OUTPUT_DIR: z.string().optional(),
  EMAIL_WEBHOOK_URL: z.string().optional(),
  CMS_WEBHOOK_URL: z.string().optional()
});

const parseList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

function parseOptionalBoolean(value?: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();

  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  throw new Error(`Invalid boolean env value: ${value}`);
}

export interface AppConfig {
  port: number;
  env: "development" | "test" | "production";
  marketTimeZone: string;
  marketCloseGraceMinutes: number;
  marketData: {
    provider: "sample" | "polygon" | "alpha_vantage";
    cacheDir?: string;
    sampleReportFile?: string;
    alphaVantage: {
      plan: "free" | "premium";
      enableMag7: boolean;
    };
  };
  modelRoutes: {
    summary: ModelRoute;
    article: ModelRoute;
  };
  apiKeys: {
    openai?: string;
    deepseek?: string;
    gemini?: string;
    anthropic?: string;
    polygon?: string;
    alphaVantage?: string;
    tavily?: string;
  };
  publish: {
    notionToken?: string;
    notionDatabaseId?: string;
    feishuAppId?: string;
    feishuAppSecret?: string;
    localMarkdownOutputDir?: string;
    emailWebhookUrl?: string;
    cmsWebhookUrl?: string;
  };
}

export function loadConfig(): AppConfig {
  const env = EnvSchema.parse(process.env);
  const alphaVantageEnableMag7Override = parseOptionalBoolean(env.ALPHA_VANTAGE_ENABLE_MAG7);
  const alphaVantagePlan = env.ALPHA_VANTAGE_PLAN;

  return {
    port: Number(env.APP_PORT),
    env: env.NODE_ENV,
    marketTimeZone: env.MARKET_TIMEZONE,
    marketCloseGraceMinutes: Number(env.MARKET_CLOSE_GRACE_MINUTES),
    marketData: {
      provider: env.MARKET_DATA_PROVIDER,
      cacheDir:
        env.MARKET_DATA_CACHE_DIR === undefined
          ? "output/cache/market-data"
          : env.MARKET_DATA_CACHE_DIR.trim() || undefined,
      sampleReportFile: env.SAMPLE_REPORT_FILE,
      alphaVantage: {
        plan: alphaVantagePlan,
        enableMag7:
          alphaVantageEnableMag7Override ?? alphaVantagePlan === "premium"
      }
    },
    modelRoutes: {
      summary: {
        primary: env.SUMMARY_MODEL as `${string}:${string}`,
        fallbacks: parseList(env.FALLBACK_SUMMARY_MODELS) as `${string}:${string}`[]
      },
      article: {
        primary: env.ARTICLE_MODEL as `${string}:${string}`,
        fallbacks: parseList(env.FALLBACK_ARTICLE_MODELS) as `${string}:${string}`[]
      }
    },
    apiKeys: {
      openai: env.OPENAI_API_KEY,
      deepseek: env.DEEPSEEK_API_KEY,
      gemini: env.GEMINI_API_KEY,
      anthropic: env.ANTHROPIC_API_KEY,
      polygon: env.POLYGON_API_KEY,
      alphaVantage: env.ALPHA_VANTAGE_API_KEY,
      tavily: env.TAVILY_API_KEY
    },
    publish: {
      notionToken: env.NOTION_TOKEN,
      notionDatabaseId: env.NOTION_DATABASE_ID,
      feishuAppId: env.FEISHU_APP_ID,
      feishuAppSecret: env.FEISHU_APP_SECRET,
      localMarkdownOutputDir:
        env.LOCAL_MARKDOWN_OUTPUT_DIR === undefined
          ? "output/reports"
          : env.LOCAL_MARKDOWN_OUTPUT_DIR.trim() || undefined,
      emailWebhookUrl: env.EMAIL_WEBHOOK_URL,
      cmsWebhookUrl: env.CMS_WEBHOOK_URL
    }
  };
}
