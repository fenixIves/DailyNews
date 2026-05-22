export interface IndexSnapshot {
  label: string;
  symbol: string;
  close: number;
  change: number;
  changePct: number;
}

export interface SectorSnapshot {
  ticker: string;
  name: string;
  close: number;
  changePct: number;
  rank: number;
}

export interface BreadthSnapshot {
  advancers: number;
  decliners: number;
  unchanged: number;
  advanceDeclineRatio: number;
  upVolume?: number;
  downVolume?: number;
}

export interface MoverSnapshot {
  ticker: string;
  name?: string;
  close?: number;
  changePct: number;
  volume?: number;
}

export type DriverCategory = "macro" | "sector" | "stock";

export interface DriverSnapshot {
  category: DriverCategory;
  title: string;
  source: string;
  url: string;
  publishedAtEt?: string;
  note?: string;
}

export type CrossAssetCategory = "commodity" | "crypto";

export interface CrossAssetSnapshot {
  category: CrossAssetCategory;
  label: string;
  symbol: string;
  close: number;
  change: number;
  changePct: number;
}

export interface TrackedStockSnapshot {
  ticker: string;
  name: string;
  close: number;
  change: number;
  changePct: number;
  volume?: number;
}

export interface MarketSignals {
  leadingSector: string;
  laggingSector: string;
  marketStyle: "risk_on" | "risk_off" | "mixed";
  leadership: string[];
  weakness: string[];
}

export interface StandardMarketReport {
  tradeDate: string;
  asOfEt: string;
  indices: {
    sp500: IndexSnapshot;
    nasdaq: IndexSnapshot;
    dow: IndexSnapshot;
    russell2000: IndexSnapshot;
    vix: IndexSnapshot;
  };
  totalEquityVolume?: number;
  crossAssets?: CrossAssetSnapshot[];
  mag7?: TrackedStockSnapshot[];
  sectorEtfs: SectorSnapshot[];
  breadth: BreadthSnapshot;
  movers: {
    topGainers: MoverSnapshot[];
    topLosers: MoverSnapshot[];
    mostActive: MoverSnapshot[];
  };
  signals: MarketSignals;
  drivers: DriverSnapshot[];
  raw?: Record<string, unknown>;
}
