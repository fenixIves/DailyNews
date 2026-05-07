export interface RunLog {
  tradeDate: string;
  status: "success" | "failed";
  createdAt: string;
  note?: string;
}

export class InMemoryRunLogRepository {
  private readonly logs: RunLog[] = [];

  add(log: RunLog): void {
    this.logs.push(log);
  }

  getLatestSuccessfulTradeDate(): string | undefined {
    return [...this.logs]
      .reverse()
      .find((log) => log.status === "success")?.tradeDate;
  }
}
