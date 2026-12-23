import { Router } from "express";
import { listAuditLogs } from "../controllers/auditController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const auditRouter = Router();

auditRouter.get("/", authenticate, authorize("ADMIN"), listAuditLogs);
