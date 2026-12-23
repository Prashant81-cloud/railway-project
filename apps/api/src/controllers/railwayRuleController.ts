import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { SCENARIO_IDS } from "../config/scenarioDefinitions";
import {
  RULE_VERIFICATION_STATUSES,
  RailwayRule,
} from "../models/RailwayRule";

const createRuleSchema = z.object({
  ruleId: z.string().trim().min(2).max(60),
  ruleName: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1500).optional(),
  scenarioId: z.enum(SCENARIO_IDS),
  sourceDocument: z.string().trim().min(2).max(250),
  sourceVersion: z.string().trim().max(80).optional(),
  sourceSection: z.string().trim().max(120).optional(),
  sourcePage: z.string().trim().max(40).optional(),
  sourceReference: z.string().trim().max(250).optional(),
  effectiveFrom: z.string().trim().optional(),
  effectiveUntil: z.string().trim().optional(),
  applicableZones: z.array(z.string().trim()).optional(),
  applicableDivisions: z.array(z.string().trim()).optional(),
  applicableStations: z.array(z.string().trim()).optional(),
  applicableGateConfigurations: z
    .array(z.enum(["NORMALLY_OPEN", "NORMALLY_CLOSED"]))
    .optional(),
  requiredEvents: z
    .array(
      z.object({
        eventType: z.string().trim().min(1),
        description: z.string().trim().optional(),
      })
    )
    .optional(),
  requiredSequence: z
    .array(
      z.object({
        fromEventType: z.string().trim().min(1),
        toEventType: z.string().trim().min(1),
        description: z.string().trim().optional(),
      })
    )
    .optional(),
  roleRequirements: z
    .array(
      z.object({
        eventType: z.string().trim().min(1),
        expectedRole: z.enum(["SM", "GK"]),
      })
    )
    .optional(),
  pnRequirements: z
    .object({
      requireMasterPN: z.boolean().optional(),
      requireGatePN: z.boolean().optional(),
      requireEquality: z.boolean().optional(),
      masterPnExpectedRole: z.enum(["SM", "GK"]).nullable().optional(),
      gatePnExpectedRole: z.enum(["SM", "GK"]).nullable().optional(),
      requireMasterBeforeGate: z.boolean().optional(),
      description: z.string().trim().optional(),
    })
    .nullable()
    .optional(),
  entityRequirements: z
    .array(
      z.object({
        eventType: z.string().trim().min(1),
        entity: z.enum(["trainNumber", "gateNumber", "direction"]),
        description: z.string().trim().optional(),
      })
    )
    .optional(),
  sourceUrl: z.string().trim().max(500).optional(),
  sourceAuthority: z.string().trim().max(250).optional(),
  sourceExcerpt: z.string().trim().max(4000).optional(),
  verificationNotes: z.string().trim().max(2000).optional(),
  timingRequirements: z
    .array(
      z.object({
        fromEventType: z.string().trim().min(1),
        toEventType: z.string().trim().min(1),
        minSeconds: z.number().min(0).nullable().optional(),
        maxSeconds: z.number().min(0).nullable().optional(),
        description: z.string().trim().optional(),
      })
    )
    .optional(),
  exceptions: z.array(z.string().trim()).optional(),
  verificationStatus: z.enum(RULE_VERIFICATION_STATUSES).optional(),
  enabled: z.boolean().optional(),
});

function ensureDbConnected(res: Response): boolean {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({
      success: false,
      message: "Database is unavailable. Please ensure MongoDB is connected.",
    });
    return false;
  }
  return true;
}

export async function listRailwayRules(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const scenarioId =
    typeof req.query.scenarioId === "string" ? req.query.scenarioId : undefined;
  const filter: Record<string, unknown> = {};
  if (scenarioId) filter.scenarioId = scenarioId;

  const rules = await RailwayRule.find(filter).sort({
    ruleId: 1,
    version: -1,
  });
  res.status(200).json({ success: true, data: rules });
}

export async function getRailwayRuleById(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const ruleId = req.params.ruleId.toUpperCase();
  const versions = await RailwayRule.find({ ruleId }).sort({ version: -1 });
  if (versions.length === 0) {
    res.status(404).json({ success: false, message: "Railway rule not found." });
    return;
  }

  res.status(200).json({
    success: true,
    data: { latest: versions[0], versions },
  });
}

/**
 * New rules default to PROVISIONAL and disabled unless explicitly configured.
 * Promoting a rule to VERIFIED requires authorised RBAC (not yet implemented).
 */
export async function createRailwayRule(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid railway rule payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  if (parsed.data.verificationStatus === "VERIFIED") {
    res.status(403).json({
      success: false,
      message:
        "Creating a rule directly as VERIFIED requires authorised RBAC verification workflow (not yet enabled in development mode). Create it as PROVISIONAL first.",
    });
    return;
  }

  const ruleId = parsed.data.ruleId.toUpperCase();
  const existing = await RailwayRule.findOne({ ruleId }).sort({ version: -1 });
  const nextVersion = (existing?.version ?? 0) + 1;

  const rule = await RailwayRule.create({
    ...parsed.data,
    ruleId,
    version: nextVersion,
    effectiveFrom: parsed.data.effectiveFrom
      ? new Date(parsed.data.effectiveFrom)
      : null,
    effectiveUntil: parsed.data.effectiveUntil
      ? new Date(parsed.data.effectiveUntil)
      : null,
    verificationStatus: parsed.data.verificationStatus ?? "PROVISIONAL",
    enabled: parsed.data.enabled ?? false,
    createdBy: "dev-user",
  });

  res.status(201).json({
    success: true,
    message: `Created ${rule.ruleId} v${rule.version} (${rule.verificationStatus}).`,
    data: rule,
  });
}

/**
 * Rule updates create a NEW immutable version rather than overwriting history.
 * Activating PROVISIONAL -> VERIFIED is blocked until authorised RBAC is implemented.
 */
export async function updateRailwayRule(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const ruleId = req.params.ruleId.toUpperCase();
  const latest = await RailwayRule.findOne({ ruleId }).sort({ version: -1 });
  if (!latest) {
    res.status(404).json({ success: false, message: "Railway rule not found." });
    return;
  }

  const partialSchema = createRuleSchema.partial();
  const parsed = partialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid rule update payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  if (
    parsed.data.verificationStatus === "VERIFIED" &&
    latest.verificationStatus !== "VERIFIED"
  ) {
    res.status(403).json({
      success: false,
      message:
        "Activating a PROVISIONAL rule as VERIFIED requires an authorised verification role (RBAC pending implementation).",
    });
    return;
  }

  const nextVersion = latest.version + 1;
  const newVersion = await RailwayRule.create({
    ruleId: latest.ruleId,
    version: nextVersion,
    ruleName: parsed.data.ruleName ?? latest.ruleName,
    description: parsed.data.description ?? latest.description,
    scenarioId: parsed.data.scenarioId ?? latest.scenarioId,
    sourceDocument: parsed.data.sourceDocument ?? latest.sourceDocument,
    sourceVersion: parsed.data.sourceVersion ?? latest.sourceVersion,
    sourceSection: parsed.data.sourceSection ?? latest.sourceSection,
    sourcePage: parsed.data.sourcePage ?? latest.sourcePage,
    sourceReference: parsed.data.sourceReference ?? latest.sourceReference,
    effectiveFrom: parsed.data.effectiveFrom
      ? new Date(parsed.data.effectiveFrom)
      : latest.effectiveFrom,
    effectiveUntil: parsed.data.effectiveUntil
      ? new Date(parsed.data.effectiveUntil)
      : latest.effectiveUntil,
    applicableZones: parsed.data.applicableZones ?? latest.applicableZones,
    applicableDivisions:
      parsed.data.applicableDivisions ?? latest.applicableDivisions,
    applicableStations:
      parsed.data.applicableStations ?? latest.applicableStations,
    applicableGateConfigurations:
      parsed.data.applicableGateConfigurations ??
      latest.applicableGateConfigurations,
    requiredEvents: parsed.data.requiredEvents ?? latest.requiredEvents,
    requiredSequence: parsed.data.requiredSequence ?? latest.requiredSequence,
    roleRequirements: parsed.data.roleRequirements ?? latest.roleRequirements,
    pnRequirements:
      parsed.data.pnRequirements !== undefined
        ? parsed.data.pnRequirements
        : latest.pnRequirements,
    timingRequirements:
      parsed.data.timingRequirements ?? latest.timingRequirements,
    entityRequirements:
      parsed.data.entityRequirements ?? latest.entityRequirements,
    sourceUrl: parsed.data.sourceUrl ?? latest.sourceUrl,
    sourceAuthority: parsed.data.sourceAuthority ?? latest.sourceAuthority,
    sourceExcerpt: parsed.data.sourceExcerpt ?? latest.sourceExcerpt,
    verificationNotes: parsed.data.verificationNotes ?? latest.verificationNotes,
    exceptions: parsed.data.exceptions ?? latest.exceptions,
    verificationStatus:
      parsed.data.verificationStatus ?? latest.verificationStatus,
    enabled: parsed.data.enabled ?? latest.enabled,
    createdBy: latest.createdBy,
    modifiedBy: "dev-user",
  });

  res.status(200).json({
    success: true,
    message: `Created new version ${newVersion.ruleId} v${newVersion.version}; previous version preserved.`,
    data: newVersion,
  });
}
