import type { DriverSnapshot, MoverSnapshot, StandardMarketReport } from "../domain/market-report";

const FOCUS_STOCKS: Record<string, string[]> = {
  AAPL: ["Apple"],
  ABBV: ["AbbVie"],
  ABT: ["Abbott"],
  ADBE: ["Adobe"],
  AMD: ["AMD", "Advanced Micro Devices"],
  AMGN: ["Amgen"],
  AMZN: ["Amazon"],
  AXP: ["American Express"],
  AVGO: ["Broadcom"],
  BA: ["Boeing"],
  BAC: ["Bank of America"],
  BKNG: ["Booking", "Booking Holdings"],
  BLK: ["BlackRock"],
  "BRK.B": ["Berkshire", "Berkshire Hathaway"],
  "BRK-B": ["Berkshire", "Berkshire Hathaway"],
  C: ["Citigroup"],
  CAT: ["Caterpillar"],
  COP: ["ConocoPhillips"],
  COST: ["Costco"],
  CRM: ["Salesforce"],
  CSCO: ["Cisco"],
  CVX: ["Chevron"],
  DHR: ["Danaher"],
  DIS: ["Disney", "Walt Disney"],
  GE: ["GE", "General Electric", "GE Aerospace"],
  GOOG: ["Google", "Alphabet"],
  GOOGL: ["Google", "Alphabet"],
  GS: ["Goldman Sachs"],
  HD: ["Home Depot"],
  HON: ["Honeywell"],
  IBM: ["IBM", "International Business Machines"],
  INTC: ["Intel"],
  INTU: ["Intuit"],
  ISRG: ["Intuitive Surgical"],
  JNJ: ["Johnson & Johnson"],
  JPM: ["JPMorgan", "JPMorgan Chase"],
  KO: ["Coca-Cola", "Coke"],
  LIN: ["Linde"],
  LLY: ["Eli Lilly", "Lilly"],
  LOW: ["Lowe's", "Lowes"],
  MA: ["Mastercard"],
  MCD: ["McDonald's", "McDonalds"],
  META: ["Meta", "Meta Platforms", "Facebook"],
  MRK: ["Merck"],
  MS: ["Morgan Stanley"],
  MSFT: ["Microsoft"],
  MU: ["Micron"],
  NEE: ["NextEra", "NextEra Energy"],
  NFLX: ["Netflix"],
  NOW: ["ServiceNow"],
  NVDA: ["NVIDIA"],
  ORCL: ["Oracle"],
  PANW: ["Palo Alto Networks"],
  PEP: ["Pepsi", "PepsiCo"],
  PG: ["Procter & Gamble", "P&G"],
  PLD: ["Prologis"],
  PM: ["Philip Morris"],
  PYPL: ["PayPal"],
  QCOM: ["Qualcomm"],
  RTX: ["RTX", "Raytheon"],
  SLB: ["Schlumberger"],
  SPGI: ["S&P Global"],
  TMO: ["Thermo Fisher"],
  TSLA: ["Tesla"],
  TXN: ["Texas Instruments"],
  UBER: ["Uber"],
  UNH: ["UnitedHealth", "UnitedHealth Group"],
  UPS: ["UPS", "United Parcel Service"],
  V: ["Visa"],
  WFC: ["Wells Fargo"],
  WMT: ["Walmart"],
  XOM: ["Exxon", "ExxonMobil"]
};

function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

export function isFocusTicker(ticker?: string): boolean {
  if (!ticker) {
    return false;
  }

  return normalizeTicker(ticker) in FOCUS_STOCKS;
}

export function filterFocusMovers(items: MoverSnapshot[]): MoverSnapshot[] {
  return items.filter((item) => isFocusTicker(item.ticker));
}

export function collectFocusStocks(report: StandardMarketReport): Array<{ label: string; terms: string[] }> {
  const tracked = new Map<string, Set<string>>();

  const register = (ticker: string, names: string[]): void => {
    const key = normalizeTicker(ticker);
    const existing = tracked.get(key) ?? new Set<string>([key.toLowerCase()]);

    for (const name of names) {
      const normalized = name.trim().toLowerCase();

      if (normalized) {
        existing.add(normalized);
      }
    }

    tracked.set(key, existing);
  };

  for (const [ticker, names] of Object.entries(FOCUS_STOCKS)) {
    register(ticker, names);
  }

  for (const stock of report.mag7 ?? []) {
    register(stock.ticker, [stock.name]);
  }

  for (const mover of [
    ...filterFocusMovers(report.movers.topGainers),
    ...filterFocusMovers(report.movers.topLosers),
    ...filterFocusMovers(report.movers.mostActive)
  ]) {
    register(mover.ticker, mover.name ? [mover.name] : []);
  }

  return [...tracked.entries()].map(([label, terms]) => ({
    label,
    terms: [...terms]
  }));
}

export function isFocusDriver(driver: DriverSnapshot): boolean {
  const text = `${driver.title} ${driver.note ?? ""}`.toLowerCase();

  return Object.entries(FOCUS_STOCKS).some(([ticker, names]) => {
    if (text.includes(ticker.toLowerCase())) {
      return true;
    }

    return names.some((name) => text.includes(name.toLowerCase()));
  });
}
