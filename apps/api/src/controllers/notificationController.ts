import type { Request, Response } from "express";
import { getDatabaseStatus } from "../config/db";
import { Notification } from "../models/Notification";

export async function listNotifications(req: Request, res: Response): Promise<void> {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return;
  }

  const filter = req.user
    ? { $or: [{ userId: req.user.id }, { userId: null }] }
    : { userId: null };

  const [items, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ ...filter, isRead: false }),
  ]);

  res.status(200).json({
    success: true,
    data: { items, unreadCount },
  });
}

export async function markNotificationRead(req: Request, res: Response): Promise<void> {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return;
  }
  await Notification.updateOne({ _id: req.params.id }, { $set: { isRead: true } });
  res.status(200).json({ success: true });
}

export async function markAllNotificationsRead(req: Request, res: Response): Promise<void> {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return;
  }
  const filter = req.user
    ? { $or: [{ userId: req.user.id }, { userId: null }], isRead: false }
    : { userId: null, isRead: false };
  await Notification.updateMany(filter, { $set: { isRead: true } });
  res.status(200).json({ success: true });
}
