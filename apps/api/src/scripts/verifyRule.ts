/**
 * Authorised-verifier CLI to promote a PROVISIONAL rule to VERIFIED.
 * Creates a NEW version (history is preserved) and records who verified it
 * and against which official document they confirmed applicability.
 *
 * This is the only sanctioned path to VERIFIED until RBAC is implemented in
 * the API. It is intended for an authorised railway safety official.
 *
 * Usage:
 *   npm run rules:verify -- --rule SR-16.03-NI-TEL-PN-NO \
 *     --verified-by "Name, Designation" \
 *     --evidence "Confirmed against SWR <station> Appx-A Rev 5, para 3.2" \
 *     [--zones SR] [--divisions MAS] [--stations XYZ] --confirm
 */
import mongoose from "mongoose";
import { env } from "../config/env";
import { RailwayRule } from "../models/RailwayRule";

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function list(name: string): string[] | undefined {
  const raw = arg(name);
  return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
}

async function main(): Promise<void> {
  const ruleId = arg("rule")?.toUpperCase();
  const verifiedBy = arg("verified-by");
  const evidence = arg("evidence");
  const confirmed = process.argv.includes("--confirm");

  if (!ruleId || !verifiedBy || !evidence || !confirmed) {
    console.error(
      "Required: --rule <ID> --verified-by <name/designation> --evidence <official document + clause confirming applicability> --confirm"
    );
    process.exit(2);
  }
  if (!env.mongoUri) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });

  const latest = await RailwayRule.findOne({ ruleId }).sort({ version: -1 });
  if (!latest) throw new Error(`Rule ${ruleId} not found.`);
  if (latest.verificationStatus === "VERIFIED") {
    console.log(`${ruleId} v${latest.version} is already VERIFIED.`);
    await mongoose.disconnect();
    return;
  }

  const base = latest.toObject() as unknown as Record<string, unknown>;
  delete base._id;
  delete base.createdAt;
  delete base.updatedAt;

  const created = await RailwayRule.create({
    ...base,
    version: latest.version + 1,
    verificationStatus: "VERIFIED",
    enabled: true,
    verifiedBy,
    verifiedAt: new Date(),
    modifiedBy: verifiedBy,
    applicableZones: list("zones") ?? latest.applicableZones,
    applicableDivisions: list("divisions") ?? latest.applicableDivisions,
    applicableStations: list("stations") ?? latest.applicableStations,
    verificationNotes: `${latest.verificationNotes ?? ""}\n\nVERIFIED by ${verifiedBy} on ${new Date().toISOString()}. Evidence: ${evidence}`.trim(),
  });

  // Retire the provisional version so only the verified version is evaluated.
  latest.enabled = false;
  await latest.save();

  console.log(`Promoted ${ruleId} to VERIFIED as v${created.version}; v${latest.version} disabled (preserved).`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[verify] Failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
