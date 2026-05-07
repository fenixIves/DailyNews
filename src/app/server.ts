import Fastify from "fastify";

import { loadConfig } from "./config";
import { shouldRunCloseReport } from "./scheduler";
import { runCloseReport } from "../pipelines/run-close-report";
import { logger } from "../utils/logger";

const config = loadConfig();
const app = Fastify({ loggerInstance: logger });

app.get("/health", async () => ({
  ok: true,
  env: config.env
}));

app.post("/jobs/close-report", async (request) => {
  const body = (request.body ?? {}) as { tradeDate?: string };
  const decision = shouldRunCloseReport({
    timeZone: config.marketTimeZone,
    graceMinutes: config.marketCloseGraceMinutes
  });
  const tradeDate = body.tradeDate ?? decision.tradeDate;

  return runCloseReport(tradeDate);
});

app.get("/jobs/close-report/decision", async () =>
  shouldRunCloseReport({
    timeZone: config.marketTimeZone,
    graceMinutes: config.marketCloseGraceMinutes
  })
);

app
  .listen({ port: config.port, host: "0.0.0.0" })
  .then(() => {
    logger.info({ port: config.port }, "DailyNews server started");
  })
  .catch((error) => {
    logger.error({ error }, "Failed to start server");
    process.exit(1);
  });
