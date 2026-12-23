import { Router } from "express";
import {
  getReviewQueueItem,
  listReviewQueue,
  syncReviewQueue,
  updateReviewQueueItem,
} from "../controllers/reviewQueueController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const reviewQueueRouter = Router();

reviewQueueRouter.get("/", authenticate, listReviewQueue);
reviewQueueRouter.post("/sync", authenticate, authorize("ADMIN", "REVIEWER"), syncReviewQueue);
reviewQueueRouter.get("/:id", authenticate, getReviewQueueItem);
reviewQueueRouter.patch("/:id", authenticate, authorize("ADMIN", "REVIEWER"), updateReviewQueueItem);
