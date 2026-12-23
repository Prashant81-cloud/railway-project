/**
 * Seeds initial ADMIN, REVIEWER, and VIEWER accounts for local development.
 * Reads passwords from env vars or generates strong random passwords and prints
 * them once to stdout — no passwords are hardcoded in source code.
 *
 * Usage:
 *   npm run users:seed
 *   SEED_ADMIN_PASSWORD=... SEED_REVIEWER_PASSWORD=... SEED_VIEWER_PASSWORD=... npm run users:seed
 */
import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { env } from "../config/env";
import { User, type UserRole } from "../models/User";

const ACCOUNTS: Array<{ name: string; email: string; role: UserRole; pwEnv: string }> = [
  { name: "System Administrator", email: "admin@railway.local", role: "ADMIN", pwEnv: "SEED_ADMIN_PASSWORD" },
  { name: "Safety Reviewer", email: "reviewer@railway.local", role: "REVIEWER", pwEnv: "SEED_REVIEWER_PASSWORD" },
  { name: "Operations Viewer", email: "viewer@railway.local", role: "VIEWER", pwEnv: "SEED_VIEWER_PASSWORD" },
];

async function main(): Promise<void> {
  if (!env.mongoUri) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });

  for (const acc of ACCOUNTS) {
    const existing = await User.findOne({ email: acc.email });
    if (existing) {
      console.log(`[users:seed] ${acc.email} (${acc.role}) already exists.`);
      continue;
    }

    const password = process.env[acc.pwEnv] || crypto.randomBytes(9).toString("base64url");
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({
      name: acc.name,
      email: acc.email,
      passwordHash,
      role: acc.role,
      isActive: true,
    });
    console.log(`[users:seed] Created ${acc.email} (${acc.role}) password: ${password}`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[users:seed] Failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
