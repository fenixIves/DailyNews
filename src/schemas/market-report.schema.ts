import { z } from "zod";

export const IndexSnapshotSchema = z.object({
  label: z.string(),
  symbol: z.string(),
  close: z.number(),
  change: z.number(),
  changePct: z.number()
});

export const SectorSnapshotSchema = z.object({
  ticker: z.string(),
  name: z.string(),
  close: z.number(),
  changePct: z.number(),
  rank: z.number().int()
});

export const BreadthSnapshotSchema = z.object({
  advancers: z.number().int(),
  decliners: z.number().int(),
  unchanged: z.number().int(),
  advanceDeclineRatio: z.number(),
  upVolume: z.number().optional(),
  downVolume: z.number().optional()
});

export const MoverSnapshotSchema = z.object({
  ticker: z.string(),
  name: z.string().optional(),
  close: z.number().optional(),
  changePct: z.number(),
  volume: z.number().optional()
});

export const DriverSnapshotSchema = z.object({
  category: z.enum(["macro", "sector", "stock"]),
  title: z.string(),
  source: z.string(),
  url: z.string().url(),
  publishedAtEt: z.string().optional(),
  note: z.string().optional()
});

export const CrossAssetSnapshotSchema = z.object({
  category: z.enum(["commodity", "crypto"]),
  label: z.string(),
  symbol: z.string(),
  close: z.number(),
  change: z.number(),
  changePct: z.number()
});

export const TrackedStockSnapshotSchema = z.object({
  ticker: z.string(),
  name: z.string(),
  close: z.number(),
  change: z.number(),
  changePct: z.number(),
  volume: z.number().optional()
});

export const MarketSignalsSchema = z.object({
  leadingSector: z.string(),
  laggingSector: z.string(),
  marketStyle: z.enum(["risk_on", "risk_off", "mixed"]),
  leadership: z.array(z.string()),
  weakness: z.array(z.string())
});

export const StandardMarketReportSchema = z.object({
  tradeDate: z.string(),
  asOfEt: z.string(),
  indices: z.object({
    sp500: IndexSnapshotSchema,
    nasdaq: IndexSnapshotSchema,
    dow: IndexSnapshotSchema,
    russell2000: IndexSnapshotSchema,
    vix: IndexSnapshotSchema
  }),
  totalEquityVolume: z.number().optional(),
  crossAssets: z.array(CrossAssetSnapshotSchema).optional(),
  mag7: z.array(TrackedStockSnapshotSchema).optional(),
  sectorEtfs: z.array(SectorSnapshotSchema).min(1),
  breadth: BreadthSnapshotSchema,
  movers: z.object({
    topGainers: z.array(MoverSnapshotSchema),
    topLosers: z.array(MoverSnapshotSchema),
    mostActive: z.array(MoverSnapshotSchema)
  }),
  signals: MarketSignalsSchema,
  drivers: z.array(DriverSnapshotSchema),
  raw: z.record(z.unknown()).optional()
});

export type StandardMarketReportInput = z.infer<typeof StandardMarketReportSchema>;
