import mongoose from "mongoose";
import { Notification, type NotificationType } from "../models/Notification";

export async function createNotification(input: {
  userId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
}): Promise<void> {
  try {
    if (Notification.db.readyState !== 1) return;
    await Notification.create({
      userId:
        input.userId && mongoose.Types.ObjectId.isValid(input.userId)
          ? new mongoose.Types.ObjectId(input.userId)
          : null,
      type: input.type,
      title: input.title,
      message: input.message,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
    });
  } catch (err) {
    console.warn("[notify] Failed to persist notification:", (err as Error).message);
  }
}
