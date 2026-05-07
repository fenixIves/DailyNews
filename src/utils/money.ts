export function roundUsd(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4
  }).format(value);
}
