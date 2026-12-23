import { Router } from "express";
import { getDashboardStats, globalSearch } from "../controllers/dashboardController";
import { authenticate } from "../middlewares/authMiddleware";

export const dashboardRouter = Router();

dashboardRouter.get("/stats", authenticate, getDashboardStats);
dashboardRouter.get("/search", authenticate, globalSearch);
