import { Router } from "express";
import { correctEvent, getEventById } from "../controllers/extractionController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const eventRouter = Router();

eventRouter.get("/:eventId", authenticate, getEventById);
eventRouter.patch("/:eventId", authenticate, authorize("ADMIN", "REVIEWER"), correctEvent);
