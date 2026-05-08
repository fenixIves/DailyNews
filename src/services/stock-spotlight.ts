import type { DriverSnapshot, MoverSnapshot, StandardMarketReport } from "../domain/market-report";

export interface SpotlightStock {
  ticker: string;
  name?: string;
  close?: number;
  changePct: number;
  volume?: number;
  roles: string[];
  newsTitles: string[];
  score: number;
}

const PROMINENT_TICKERS = new Set([
  "AAPL",
  "AMZN",
  "AMD",
  "AVGO",
  "COIN",
  "GOOGL",
  "META",
  "MSFT",
  "NFLX",
  "NVDA",
  "PLTR",
  "SMCI",
  "TSLA"
]);

function matchesDriver(driver: DriverSnapshot, mover: MoverSnapshot): boolean {
  const haystack = `${driver.title} ${driver.note ?? ""}`.toLowerCase();
  const ticker = mover.ticker.toLowerCase();
  const companyName = mover.name?.toLowerCase();

  return haystack.includes(ticker) || (companyName ? haystack.includes(companyName) : false);
}

function volumeBonus(volume?: number): number {
  if (!volume) {
    return 0;
  }

  if (volume >= 100_000_000) {
    return 3;
  }
  if (volume >= 50_000_000) {
    return 2;
  }
  if (volume >= 10_000_000) {
    return 1;
  }

  return 0;
}

function roleBonus(roles: string[]): number {
  return roles.reduce((sum, role) => {
    if (role === "成交活跃") {
      return sum + 2;
    }
    if (role === "涨幅榜" || role === "跌幅榜") {
      return sum + 1;
    }
    return sum;
  }, 0);
}

export function buildSpotlightStocks(
  report: StandardMarketReport,
  limit = 5
): SpotlightStock[] {
  const candidates = new Map<
    string,
    {
      mover: MoverSnapshot;
      roles: Set<string>;
      newsTitles: Set<string>;
    }
  >();

  const register = (mover: MoverSnapshot, role: string) => {
    const key = mover.ticker.toUpperCase();
    const existing = candidates.get(key);

    if (existing) {
      existing.roles.add(role);
      for (const driver of report.drivers) {
        if (driver.category === "stock" && matchesDriver(driver, mover)) {
          existing.newsTitles.add(driver.title);
        }
      }
      return;
    }

    const newsTitles = new Set<string>();

    for (const driver of report.drivers) {
      if (driver.category === "stock" && matchesDriver(driver, mover)) {
        newsTitles.add(driver.title);
      }
    }

    candidates.set(key, {
      mover,
      roles: new Set([role]),
      newsTitles
    });
  };

  for (const mover of report.movers.topGainers) {
    register(mover, "涨幅榜");
  }
  for (const mover of report.movers.topLosers) {
    register(mover, "跌幅榜");
  }
  for (const mover of report.movers.mostActive) {
    register(mover, "成交活跃");
  }

  return [...candidates.values()]
    .map(({ mover, roles, newsTitles }) => {
      const resolvedRoles = [...roles];
      const resolvedNewsTitles = [...newsTitles];
      const prominentBonus = PROMINENT_TICKERS.has(mover.ticker.toUpperCase()) ? 3 : 0;
      const newsBonus = resolvedNewsTitles.length > 0 ? 2 : 0;
      const score =
        Math.abs(mover.changePct) +
        roleBonus(resolvedRoles) +
        volumeBonus(mover.volume) +
        prominentBonus +
        newsBonus;

      return {
        ticker: mover.ticker,
        name: mover.name,
        close: mover.close,
        changePct: mover.changePct,
        volume: mover.volume,
        roles: resolvedRoles,
        newsTitles: resolvedNewsTitles,
        score
      } satisfies SpotlightStock;
    })
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      if (Math.abs(right.changePct) !== Math.abs(left.changePct)) {
        return Math.abs(right.changePct) - Math.abs(left.changePct);
      }
      return (right.volume ?? 0) - (left.volume ?? 0);
    })
    .slice(0, limit);
}
