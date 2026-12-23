import { Router } from "express";
import {
  exportCsvReport,
  exportSummaryPdf,
  exportTransactionPdf,
  getDailySummary,
  getExceptionDetailsReport,
  getGateWiseReport,
  getTransactionReportJson,
} from "../controllers/reportController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const reportRouter = Router();

reportRouter.get("/daily-summary", authenticate, getDailySummary);
reportRouter.get("/gate-wise", authenticate, getGateWiseReport);
reportRouter.get("/exceptions", authenticate, getExceptionDetailsReport);
reportRouter.get("/transactions/:transactionId", authenticate, getTransactionReportJson);
reportRouter.get(
  "/transactions/:transactionId/pdf",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  exportTransactionPdf
);
reportRouter.get(
  "/summary/pdf",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  exportSummaryPdf
);
reportRouter.get(
  "/export/csv",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  exportCsvReport
);
