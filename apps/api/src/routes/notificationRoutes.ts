import { Router } from "express";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../controllers/notificationController";
import { authenticate } from "../middlewares/authMiddleware";

export const notificationRouter = Router();

notificationRouter.get("/", authenticate, listNotifications);
notificationRouter.post("/read-all", authenticate, markAllNotificationsRead);
notificationRouter.patch("/:id/read", authenticate, markNotificationRead);
