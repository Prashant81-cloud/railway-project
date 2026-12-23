import { Router } from "express";
import {
  evaluateTransaction,
  getTransactionCompliance,
} from "../controllers/complianceController";
import {
  classifyTransaction,
  getTransactionClassification,
  reviewClassification,
} from "../controllers/scenarioController";
import {
  getTransactionById,
  listAllTransactions,
  updateTransaction,
} from "../controllers/transactionController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const transactionRouter = Router();

transactionRouter.get("/", authenticate, listAllTransactions);
transactionRouter.get("/:transactionId", authenticate, getTransactionById);
transactionRouter.patch(
  "/:transactionId",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  updateTransaction
);
transactionRouter.post(
  "/:transactionId/classify",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  classifyTransaction
);
transactionRouter.get(
  "/:transactionId/classification",
  authenticate,
  getTransactionClassification
);
transactionRouter.patch(
  "/:transactionId/classification/review",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  reviewClassification
);
transactionRouter.post(
  "/:transactionId/evaluate-compliance",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  evaluateTransaction
);
transactionRouter.get(
  "/:transactionId/compliance",
  authenticate,
  getTransactionCompliance
);
