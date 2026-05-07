export interface RetryOptions {
  retries?: number;
  minDelayMs?: number;
  backoffFactor?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const retries = options.retries ?? 2;
  const minDelayMs = options.minDelayMs ?? 400;
  const backoffFactor = options.backoffFactor ?? 2;

  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retries) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === retries) {
        break;
      }
      await sleep(minDelayMs * backoffFactor ** attempt);
      attempt += 1;
    }
  }

  throw lastError;
}
