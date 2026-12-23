/**
 * Seeds clearly labeled SYNTHETIC hackathon demo LC gate configurations.
 * Usage: npm run demo:seed
 */
import mongoose from "mongoose";
import { env } from "../config/env";
import { GateConfiguration } from "../models/GateConfiguration";

const DEMO_GATES = [
  {
    stationName: "Delhi Cantt (Demo)",
    stationCode: "DEC",
    gateNumber: "LC-12",
    normalState: "NORMALLY_OPEN" as const,
    location: "INSIDE_FIRST_STOP_SIGNAL" as const,
    isInterlocked: false,
    hasTelephone: true,
    railwayZone: "NR-DEMO",
    railwayDivision: "DLI-DEMO",
    dataSource: "SYNTHETIC_DEMO" as const,
    notes: "Synthetic hackathon demo gate configuration — NOT an official railway record.",
  },
  {
    stationName: "Delhi Cantt (Demo)",
    stationCode: "DEC",
    gateNumber: "LC-14",
    normalState: "NORMALLY_CLOSED" as const,
    location: "OUTSIDE_FIRST_STOP_SIGNAL" as const,
    isInterlocked: false,
    hasTelephone: true,
    railwayZone: "NR-DEMO",
    railwayDivision: "DLI-DEMO",
    dataSource: "SYNTHETIC_DEMO" as const,
    notes: "Synthetic hackathon demo gate configuration — NOT an official railway record.",
  },
  {
    stationName: "Bhopal Junction (Demo)",
    stationCode: "BPL",
    gateNumber: "LC-18",
    normalState: "NORMALLY_OPEN" as const,
    location: "OUTSIDE_FIRST_STOP_SIGNAL" as const,
    isInterlocked: false,
    hasTelephone: true,
    railwayZone: "WCR-DEMO",
    railwayDivision: "BPL-DEMO",
    dataSource: "SYNTHETIC_DEMO" as const,
    notes: "Synthetic hackathon demo gate configuration — NOT an official railway record.",
  },
];

async function main(): Promise<void> {
  if (!env.mongoUri) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });

  for (const gate of DEMO_GATES) {
    await GateConfiguration.updateOne(
      { stationCode: gate.stationCode, gateNumber: gate.gateNumber },
      { $setOnInsert: gate },
      { upsert: true }
    );
    console.log(`[demo:seed] Ready: ${gate.stationCode} / ${gate.gateNumber} (${gate.normalState}, SYNTHETIC_DEMO)`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[demo:seed] Failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
