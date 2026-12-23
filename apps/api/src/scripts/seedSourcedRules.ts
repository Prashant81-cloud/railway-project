/**
 * Seeds source-cited railway rules (PROVISIONAL) into MongoDB.
 * Idempotent: a new version is only created if the content differs from the
 * latest stored version. Never overwrites historical versions.
 *
 * Usage: npm run rules:seed
 */
import mongoose from "mongoose";
import { env } from "../config/env";
import { SOURCED_RULE_SEEDS } from "../config/sourcedRules";
import { RailwayRule } from "../models/RailwayRule";

function fingerprint(obj: unknown): string {
  return JSON.stringify(obj);
}

async function main(): Promise<void> {
  if (!env.mongoUri) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });

  for (const seed of SOURCED_RULE_SEEDS) {
    const latest = await RailwayRule.findOne({ ruleId: seed.ruleId }).sort({ version: -1 });
    const comparable = {
      ruleName: seed.ruleName,
      sourceSection: seed.sourceSection,
      sourceExcerpt: seed.sourceExcerpt,
      requiredEvents: seed.requiredEvents,
      requiredSequence: seed.requiredSequence,
      roleRequirements: seed.roleRequirements,
      entityRequirements: seed.entityRequirements,
      pnRequirements: seed.pnRequirements,
      timingRequirements: seed.timingRequirements ?? [],
    };

    if (latest) {
      const stored = {
        ruleName: latest.ruleName,
        sourceSection: latest.sourceSection,
        sourceExcerpt: latest.sourceExcerpt,
        requiredEvents: latest.requiredEvents.map((e) => ({ eventType: e.eventType, description: e.description })),
        requiredSequence: latest.requiredSequence.map((s) => ({
          fromEventType: s.fromEventType,
          toEventType: s.toEventType,
          description: s.description,
        })),
        roleRequirements: latest.roleRequirements.map((r) => ({ eventType: r.eventType, expectedRole: r.expectedRole })),
        entityRequirements: latest.entityRequirements.map((r) => ({
          eventType: r.eventType,
          entity: r.entity,
          description: r.description,
        })),
        pnRequirements: latest.pnRequirements
          ? {
              requireMasterPN: latest.pnRequirements.requireMasterPN,
              requireGatePN: latest.pnRequirements.requireGatePN,
              requireEquality: latest.pnRequirements.requireEquality,
              masterPnExpectedRole: latest.pnRequirements.masterPnExpectedRole,
              gatePnExpectedRole: latest.pnRequirements.gatePnExpectedRole,
              requireMasterBeforeGate: latest.pnRequirements.requireMasterBeforeGate,
              description: latest.pnRequirements.description,
            }
          : null,
        timingRequirements: (latest.timingRequirements ?? []).map((t) => ({
          fromEventType: t.fromEventType,
          toEventType: t.toEventType,
          fromEventFilter: t.fromEventFilter ?? "ANY",
          toEventFilter: t.toEventFilter ?? "ANY",
          minSeconds: t.minSeconds ?? null,
          maxSeconds: t.maxSeconds ?? null,
          unit: t.unit ?? "seconds",
          description: t.description ?? "",
        })),
      };
      if (fingerprint(stored) === fingerprint(comparable)) {
        console.log(`[seed] ${seed.ruleId} v${latest.version} unchanged (${latest.verificationStatus}).`);
        continue;
      }
    }

    const version = (latest?.version ?? 0) + 1;
    await RailwayRule.create({
      ...seed,
      version,
      verificationStatus: "PROVISIONAL",
      enabled: true,
      createdBy: "seed:sourcedRules",
    });
    console.log(`[seed] Created ${seed.ruleId} v${version} (PROVISIONAL).`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[seed] Failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
