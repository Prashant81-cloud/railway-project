import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGODB_URI: z.string().trim().default(""),
  AI_SERVICE_URL: z
    .string()
    .url()
    .default("http://localhost:8000")
    .transform((url) => url.replace(/\/+$/, "")),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  AI_PREPARE_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  AI_TRANSCRIBE_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
  AI_DIARIZE_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
  STORAGE_BASE_DIR: z.string().trim().default("./storage"),
  MAX_AUDIO_FILE_SIZE_MB: z.coerce.number().int().positive().default(100),
  JWT_SECRET: z.string().min(16).default("dev-only-change-jwt-secret-min-16-chars"),
  JWT_EXPIRES_IN: z.string().default("12h"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("[env] Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  port: parsed.data.PORT,
  nodeEnv: parsed.data.NODE_ENV,
  mongoUri: parsed.data.MONGODB_URI,
  aiServiceUrl: parsed.data.AI_SERVICE_URL,
  corsOrigin: parsed.data.CORS_ORIGIN,
  aiRequestTimeoutMs: parsed.data.AI_REQUEST_TIMEOUT_MS,
  aiPrepareTimeoutMs: parsed.data.AI_PREPARE_TIMEOUT_MS,
  aiTranscribeTimeoutMs: parsed.data.AI_TRANSCRIBE_TIMEOUT_MS,
  aiDiarizeTimeoutMs: parsed.data.AI_DIARIZE_TIMEOUT_MS,
  storageBaseDir: path.resolve(process.cwd(), parsed.data.STORAGE_BASE_DIR),
  maxAudioFileSizeMb: parsed.data.MAX_AUDIO_FILE_SIZE_MB,
  maxAudioFileSizeBytes: parsed.data.MAX_AUDIO_FILE_SIZE_MB * 1024 * 1024,
  jwtSecret: parsed.data.JWT_SECRET,
  jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
};
