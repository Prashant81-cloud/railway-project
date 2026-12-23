import { Router } from "express";
import { listScenarioDefinitions } from "../controllers/scenarioController";
import { authenticate } from "../middlewares/authMiddleware";

export const scenarioRouter = Router();

scenarioRouter.get("/", authenticate, listScenarioDefinitions);
