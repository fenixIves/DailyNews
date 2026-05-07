import { formatDateInTimeZone, hasMarketClosed } from "../utils/timezone";

export function shouldRunCloseReport(params: {
  now?: Date;
  timeZone: string;
  graceMinutes: number;
  lastRunTradeDate?: string;
}): { shouldRun: boolean; tradeDate: string } {
  const now = params.now ?? new Date();
  const tradeDate = formatDateInTimeZone(now, params.timeZone);

  if (!hasMarketClosed(now, params.timeZone, params.graceMinutes)) {
    return { shouldRun: false, tradeDate };
  }

  return {
    shouldRun: params.lastRunTradeDate !== tradeDate,
    tradeDate
  };
}
