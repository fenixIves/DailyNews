import { z } from "zod";

export const StructuredSummarySchema = z.object({
  marketMood: z.string(),
  keyTakeaways: z.array(z.string()).min(3).max(5),
  breadthRead: z.string(),
  leadershipRead: z.string(),
  riskRead: z.string(),
  sectorHighlights: z.array(z.string()).min(2).max(5),
  topMoversNote: z.string(),
  watchList: z.array(z.string()).min(2).max(5)
});

export type StructuredSummaryInput = z.infer<typeof StructuredSummarySchema>;
