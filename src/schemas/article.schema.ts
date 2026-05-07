import { z } from "zod";

export const GeneratedArticleSchema = z.object({
  variant: z.enum(["headline", "social", "longform"]),
  title: z.string(),
  body: z.string()
});

export const GeneratedArticleSetSchema = z.object({
  tradeDate: z.string(),
  articles: z.array(GeneratedArticleSchema).min(1)
});

export type GeneratedArticleSetInput = z.infer<typeof GeneratedArticleSetSchema>;
