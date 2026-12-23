import { Router } from "express";
import {
  createRailwayRule,
  getRailwayRuleById,
  listRailwayRules,
  updateRailwayRule,
} from "../controllers/railwayRuleController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const railwayRuleRouter = Router();

railwayRuleRouter.get("/", authenticate, listRailwayRules);
railwayRuleRouter.get("/:ruleId", authenticate, getRailwayRuleById);
railwayRuleRouter.post("/", authenticate, authorize("ADMIN"), createRailwayRule);
railwayRuleRouter.patch("/:ruleId", authenticate, authorize("ADMIN"), updateRailwayRule);
