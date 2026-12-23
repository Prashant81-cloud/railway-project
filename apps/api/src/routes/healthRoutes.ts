import { Router } from "express";
import {
  getAiHealth,
  getApiHealth,
  getDbHealth,
} from "../controllers/healthController";

export const healthRouter = Router();

healthRouter.get("/", getApiHealth);
healthRouter.get("/db", getDbHealth);
healthRouter.get("/ai", getAiHealth);
