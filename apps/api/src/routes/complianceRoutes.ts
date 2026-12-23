import { Router } from "express";
import {
  getComplianceResultById,
  listComplianceResults,
} from "../controllers/complianceController";
import { authenticate } from "../middlewares/authMiddleware";

export const complianceRouter = Router();

complianceRouter.get("/", authenticate, listComplianceResults);
complianceRouter.get("/:resultId", authenticate, getComplianceResultById);
