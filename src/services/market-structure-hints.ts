import type { StandardMarketReport } from "../domain/market-report";

export interface MarketStructureHints {
  indexProxyNote: string;
  volatilitySeriesNote: string;
}

export function buildMarketStructureHints(report: StandardMarketReport): MarketStructureHints {
  const vixSymbol = report.indices.vix.symbol.toUpperCase();
  const vixLabel = report.indices.vix.label;
  const usesProxyIndices = [
    report.indices.sp500,
    report.indices.nasdaq,
    report.indices.dow,
    report.indices.russell2000
  ].some((item) => item.label.toLowerCase().includes("proxy"));

  return {
    indexProxyNote: usesProxyIndices
      ? "SPY/QQQ/DIA/IWM are tradable ETF proxies, not official cash indices. When quoting their closes, describe them as proxy prices and avoid calling them cash index points."
      : "The broad-market index fields represent official index levels unless otherwise noted.",
    volatilitySeriesNote:
      vixSymbol === "VIX" && !vixLabel.toLowerCase().includes("proxy")
        ? "The volatility series is the official VIX index and can be called VIX."
        : `${vixSymbol} is a volatility proxy instrument, not the official spot VIX index. Never call it 'VIX' or '恐慌指数'; describe it as a volatility proxy or ETF proxy only.`
  };
}
