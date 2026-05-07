import type { StandardMarketReport } from "../domain/market-report";
import { validateMarketReport } from "../services/qa-validator";

export function buildStandardJson(report: StandardMarketReport): StandardMarketReport {
  const sortedSectors = [...report.sectorEtfs]
    .sort((left, right) => right.changePct - left.changePct)
    .map((sector, index) => ({
      ...sector,
      rank: index + 1
    }));

  const leadingSector = sortedSectors[0]?.name ?? report.signals.leadingSector;
  const laggingSector =
    sortedSectors[sortedSectors.length - 1]?.name ?? report.signals.laggingSector;

  const marketStyle =
    report.indices.sp500.changePct > 0 &&
    report.indices.nasdaq.changePct > 0 &&
    report.indices.vix.changePct < 0
      ? "risk_on"
      : report.indices.sp500.changePct < 0 &&
          report.indices.nasdaq.changePct < 0 &&
          report.indices.vix.changePct > 0
        ? "risk_off"
        : "mixed";

  return validateMarketReport({
    ...report,
    sectorEtfs: sortedSectors,
    signals: {
      ...report.signals,
      leadingSector,
      laggingSector,
      marketStyle,
      leadership: sortedSectors.slice(0, 3).map((item) => item.name),
      weakness: sortedSectors.slice(-3).map((item) => item.name)
    }
  });
}
