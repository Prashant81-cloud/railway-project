import mongoose from "mongoose";
import { env } from "./env";

const READY_STATE_LABELS: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

function sanitizeMongoError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/\/\/[^@\s]+@/, "//***:***@");
}

export function getDatabaseStatus(): {
  connected: boolean;
  state: string;
  configured: boolean;
} {
  const readyState = mongoose.connection.readyState;
  return {
    connected: readyState === 1,
    state: READY_STATE_LABELS[readyState] ?? "unknown",
    configured: env.mongoUri.length > 0,
  };
}

export async function connectDatabase(): Promise<boolean> {
  if (!env.mongoUri) {
    console.warn("[db] MONGODB_URI is not configured. Running without database connection.");
    return false;
  }

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("[db] Connected to MongoDB successfully.");
    return true;
  } catch (error) {
    console.error(`[db] MongoDB connection failed: ${sanitizeMongoError(error)}`);
    return false;
  }
}
