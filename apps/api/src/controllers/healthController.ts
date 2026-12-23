import type { Request, Response } from "express";
import { getDatabaseStatus } from "../config/db";
import { checkAiServiceHealth } from "../services/aiServiceClient";

export function getApiHealth(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    message: "Railway Compliance API is running",
    service: "api",
  });
}

export function getDbHealth(_req: Request, res: Response): void {
  const dbStatus = getDatabaseStatus();
  const statusCode = dbStatus.connected ? 200 : 503;

  res.status(statusCode).json({
    success: dbStatus.connected,
    message: dbStatus.connected
      ? "MongoDB is connected"
      : dbStatus.configured
        ? "MongoDB is not connected"
        : "MONGODB_URI is not configured",
    service: "mongodb",
    data: dbStatus,
  });
}

export async function getAiHealth(_req: Request, res: Response): Promise<void> {
  const aiStatus = await checkAiServiceHealth();
  const isAvailable = aiStatus.reachable && aiStatus.status === "connected";
  const statusCode = isAvailable ? 200 : 503;

  res.status(statusCode).json({
    success: isAvailable,
    message: aiStatus.message,
    service: "ai-service",
    data: aiStatus,
  });
}
