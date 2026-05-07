export type ArticleVariant = "headline" | "social" | "longform";

export interface StructuredSummary {
  marketMood: string;
  keyTakeaways: string[];
  breadthRead: string;
  leadershipRead: string;
  riskRead: string;
  sectorHighlights: string[];
  topMoversNote: string;
  watchList: string[];
}

export interface GeneratedArticle {
  variant: ArticleVariant;
  title: string;
  body: string;
}

export interface GeneratedArticleSet {
  tradeDate: string;
  articles: GeneratedArticle[];
}
