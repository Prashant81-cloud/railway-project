import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { attachRequestId } from "./middlewares/authMiddleware";
import { errorHandler, notFoundHandler } from "./middlewares/errorMiddleware";
import { auditRouter } from "./routes/auditRoutes";
import { authRouter } from "./routes/authRoutes";
import { complianceRouter } from "./routes/complianceRoutes";
import { dashboardRouter } from "./routes/dashboardRoutes";
import { eventRouter } from "./routes/eventRoutes";
import { healthRouter } from "./routes/healthRoutes";
import { notificationRouter } from "./routes/notificationRoutes";
import { railwayRuleRouter } from "./routes/railwayRuleRoutes";
import { recordingRouter } from "./routes/recordingRoutes";
import { reportRouter } from "./routes/reportRoutes";
import { reviewQueueRouter } from "./routes/reviewQueueRoutes";
import { scenarioRouter } from "./routes/scenarioRoutes";
import { transactionRouter } from "./routes/transactionRoutes";

export function createApp(): express.Express {
  const app = express();

  app.use(attachRequestId);
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: false,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // Public health & login endpoints
  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);

  // Authenticated & RBAC-protected routes
  app.use("/api/recordings", recordingRouter);
  app.use("/api/events", eventRouter);
  app.use("/api/transactions", transactionRouter);
  app.use("/api/scenarios", scenarioRouter);
  app.use("/api/railway-rules", railwayRuleRouter);
  app.use("/api/compliance-results", complianceRouter);
  app.use("/api/review-queue", reviewQueueRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/reports", reportRouter);
  app.use("/api/audit-logs", auditRouter);
  app.use("/api/notifications", notificationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
