import type { CrossAssetSnapshot, StandardMarketReport } from "../domain/market-report";

export interface CrossAssetHighlight {
  category: CrossAssetSnapshot["category"];
  label: string;
  symbol: string;
  change: number;
  changePct: number;
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function rankByAbsoluteMove(items: CrossAssetSnapshot[]): CrossAssetSnapshot[] {
  return [...items].sort((left, right) => Math.abs(right.changePct) - Math.abs(left.changePct));
}

function describeGroup(
  label: string,
  items: CrossAssetSnapshot[]
): string | undefined {
  if (items.length === 0) {
    return undefined;
  }

  const ranked = rankByAbsoluteMove(items);
  const positives = ranked.filter((item) => item.changePct > 0);
  const negatives = ranked.filter((item) => item.changePct < 0);

  if (positives.length === ranked.length) {
    const lead = positives[0];
    return `${label}${ranked.length > 1 ? "整体偏强" : "走强"}，${lead.label}涨${formatPct(lead.changePct).replace("+", "")}`;
  }

  if (negatives.length === ranked.length) {
    const lead = negatives[0];
    return `${label}${ranked.length > 1 ? "整体回落" : "走弱"}，${lead.label}跌${formatPct(lead.changePct)}`;
  }

  const strongestUp = positives[0];
  const strongestDown = negatives[0];

  if (strongestUp && strongestDown) {
    return `${label}分化，${strongestUp.label}涨${formatPct(strongestUp.changePct).replace("+", "")}，${strongestDown.label}跌${formatPct(strongestDown.changePct)}`;
  }

  return undefined;
}

export function buildCrossAssetHighlights(
  report: StandardMarketReport,
  limit = 3
): CrossAssetHighlight[] {
  const crossAssets = report.crossAssets ?? [];

  return rankByAbsoluteMove(crossAssets)
    .slice(0, limit)
    .map((item) => ({
      category: item.category,
      label: item.label,
      symbol: item.symbol,
      change: item.change,
      changePct: item.changePct
    }));
}

export function buildCrossAssetBrief(report: StandardMarketReport): string | undefined {
  const crossAssets = report.crossAssets ?? [];

  if (crossAssets.length === 0) {
    return undefined;
  }

  const commodities = crossAssets.filter((item) => item.category === "commodity");
  const cryptos = crossAssets.filter((item) => item.category === "crypto");
  const sentences = [
    describeGroup("商品端", commodities),
    describeGroup("加密资产端", cryptos)
  ].filter((value): value is string => Boolean(value));

  if (sentences.length === 0) {
    return undefined;
  }

  return `跨资产方面，${sentences.join("；")}。`;
}
