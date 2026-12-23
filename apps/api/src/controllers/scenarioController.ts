import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import {
  SCENARIO_DEFINITION_MAP,
  SCENARIO_DEFINITIONS,
  SCENARIO_IDS,
} from "../config/scenarioDefinitions";
import { OperationalEvent, type IOperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import {
  CLASSIFICATION_REVIEW_STATUSES,
  CLASSIFICATION_STATUSES,
  ScenarioClassification,
  type IClassificationCorrectionEntry,
} from "../models/ScenarioClassification";
import { Transaction, type ITransaction } from "../models/Transaction";
import {
  classifyTransactionScenario,
  type ClassifiableEvent,
} from "../services/scenarioClassifier";

const classifyBodySchema = z.object({
  gateNormalState: z.enum(["NORMALLY_OPEN", "NORMALLY_CLOSED"]).nullable().optional(),
});

const reviewClassificationSchema = z.object({
  reviewedStatus: z.enum(CLASSIFICATION_REVIEW_STATUSES).optional(),
  scenarioId: z.enum(SCENARIO_IDS).nullable().optional(),
  classificationStatus: z.enum(CLASSIFICATION_STATUSES).optional(),
  note: z.string().trim().max(500).optional(),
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

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

function toClassifiable(ev: IOperationalEvent): ClassifiableEvent {
  return {
    _id: ev._id as mongoose.Types.ObjectId,
    eventType: ev.eventType,
    speakerRole: ev.speakerRole,
    timestamp: { start: ev.timestamp.start, end: ev.timestamp.end },
    evidenceText: ev.evidenceText,
  };
}

async function classifyAndPersistTransaction(
  tx: ITransaction,
  gateNormalState?: "NORMALLY_OPEN" | "NORMALLY_CLOSED" | null
) {
  const events = await OperationalEvent.find({
    _id: { $in: tx.eventIds },
  }).sort({ "timestamp.start": 1 });

  // Retrieve earlier transactions on the SAME gate in the SAME recording only
  let priorEventsOnSameGate: ClassifiableEvent[] = [];
  if (tx.gateNumber) {
    const priorTxs = await Transaction.find({
      recordingId: tx.recordingId,
      reconstructionAttempt: tx.reconstructionAttempt,
      gateNumber: tx.gateNumber,
      startTime: { $lt: tx.startTime },
      _id: { $ne: tx._id },
    }).select("eventIds");

    const priorEventIds = priorTxs.flatMap((t) => t.eventIds);
    if (priorEventIds.length > 0) {
      const priorDocs = await OperationalEvent.find({
        _id: { $in: priorEventIds },
      }).sort({ "timestamp.start": 1 });
      priorEventsOnSameGate = priorDocs.map(toClassifiable);
    }
  }

  const result = classifyTransactionScenario({
    events: events.map(toClassifiable),
    primaryTrainNumber: tx.primaryTrainNumber,
    gateNumber: tx.gateNumber,
    direction: tx.direction,
    gateNormalState: gateNormalState ?? null,
    priorEventsOnSameGate,
  });

  const latest = await ScenarioClassification.findOne({
    transactionId: tx._id,
  }).sort({ attemptNumber: -1 });
  const nextAttempt = (latest?.attemptNumber ?? 0) + 1;

  // Mark prior non-stale results stale without overwriting human review records
  await ScenarioClassification.updateMany(
    { transactionId: tx._id, isStale: false },
    { $set: { isStale: true } }
  );

  return ScenarioClassification.create({
    transactionId: tx._id,
    recordingId: tx.recordingId,
    attemptNumber: nextAttempt,
    scenarioId: result.scenarioId,
    scenarioName: result.scenarioName,
    classificationStatus: result.classificationStatus,
    confidence: result.confidence,
    supportingEventIds: result.supportingEventIds,
    supportingEvidence: result.supportingEvidence,
    missingEvidence: result.missingEvidence,
    contradictoryEvidence: result.contradictoryEvidence,
    alternativeScenarios: result.alternativeScenarios,
    reasoningSummary: result.reasoningSummary,
    scenarioDefinitionVersion: result.scenarioDefinitionVersion,
    scenarioDefinitionSource: result.scenarioDefinitionSource,
    classificationMethod: result.classificationMethod,
    gateNormalStateInput: gateNormalState ?? null,
    isStale: false,
    reviewedStatus: "NOT_REVIEWED",
    originalAiSnapshot: {
      scenarioId: result.scenarioId,
      scenarioName: result.scenarioName,
      classificationStatus: result.classificationStatus,
    },
    reviewerCorrections: [],
  });
}

export function listScenarioDefinitions(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    data: SCENARIO_DEFINITIONS,
  });
}

export async function classifyTransaction(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const parsedBody = classifyBodySchema.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    res.status(400).json({
      success: false,
      message: "Invalid classification request payload.",
    });
    return;
  }

  const tx = await Transaction.findById(transactionId);
  if (!tx) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  const saved = await classifyAndPersistTransaction(
    tx,
    parsedBody.data.gateNormalState ?? null
  );

  res.status(200).json({
    success: true,
    message: saved.scenarioName
      ? `Classified as "${saved.scenarioName}" (${saved.classificationStatus}).`
      : `Classification result: ${saved.classificationStatus}.`,
    data: saved,
  });
}

export async function getTransactionClassification(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const [latest, historyCount] = await Promise.all([
    ScenarioClassification.findOne({ transactionId }).sort({ attemptNumber: -1 }),
    ScenarioClassification.countDocuments({ transactionId }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      latest,
      historyCount,
    },
  });
}

export async function classifyRecordingTransactions(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid recording ID format." });
    return;
  }

  const parsedBody = classifyBodySchema.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    res.status(400).json({
      success: false,
      message: "Invalid classification request payload.",
    });
    return;
  }

  const latestRun = await ReconstructionRun.findOne({
    recordingId: id,
    status: "COMPLETED",
  }).sort({ attemptNumber: -1 });

  if (!latestRun) {
    res.status(400).json({
      success: false,
      message:
        "No reconstructed transactions found for this recording. Please reconstruct transactions first.",
    });
    return;
  }

  const transactions = await Transaction.find({
    recordingId: id,
    reconstructionAttempt: latestRun.attemptNumber,
  }).sort({ startTime: 1 });

  if (transactions.length === 0) {
    res.status(400).json({
      success: false,
      message: "No eligible transactions available to classify.",
    });
    return;
  }

  const results = [];
  for (const tx of transactions) {
    const classified = await classifyAndPersistTransaction(
      tx,
      parsedBody.data.gateNormalState ?? null
    );
    results.push(classified);
  }

  res.status(200).json({
    success: true,
    message: `Classified ${results.length} transaction(s).`,
    data: results,
  });
}

/**
 * Audited human review endpoint for scenario classifications.
 * Preserves originalAiSnapshot without overwriting.
 * NOTE: Authentication/RBAC middleware should be added before production.
 */
export async function reviewClassification(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const parsed = reviewClassificationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid review payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const classification = await ScenarioClassification.findOne({
    transactionId,
  }).sort({ attemptNumber: -1 });

  if (!classification) {
    res.status(404).json({
      success: false,
      message: "No scenario classification found for this transaction.",
    });
    return;
  }

  const now = new Date();
  const note = parsed.data.note ?? null;
  const entries: IClassificationCorrectionEntry[] = [];

  if (
    parsed.data.scenarioId !== undefined &&
    parsed.data.scenarioId !== classification.scenarioId
  ) {
    const nextName = parsed.data.scenarioId
      ? SCENARIO_DEFINITION_MAP.get(parsed.data.scenarioId)?.scenarioName ?? null
      : null;
    entries.push({
      action: "OVERRIDE_SCENARIO",
      field: "scenarioId",
      originalValue: classification.scenarioId ?? null,
      correctedValue: parsed.data.scenarioId ?? null,
      note,
      timestamp: now,
    });
    classification.scenarioId = parsed.data.scenarioId;
    classification.scenarioName = nextName;
  }

  if (
    parsed.data.classificationStatus &&
    parsed.data.classificationStatus !== classification.classificationStatus
  ) {
    entries.push({
      action: "OVERRIDE_STATUS",
      field: "classificationStatus",
      originalValue: classification.classificationStatus,
      correctedValue: parsed.data.classificationStatus,
      note,
      timestamp: now,
    });
    classification.classificationStatus = parsed.data.classificationStatus;
  }

  if (
    parsed.data.reviewedStatus &&
    parsed.data.reviewedStatus !== classification.reviewedStatus
  ) {
    entries.push({
      action: "REVIEW_STATUS",
      field: "reviewedStatus",
      originalValue: classification.reviewedStatus,
      correctedValue: parsed.data.reviewedStatus,
      note,
      timestamp: now,
    });
    classification.reviewedStatus = parsed.data.reviewedStatus;
  } else if (entries.length > 0 && classification.reviewedStatus === "NOT_REVIEWED") {
    classification.reviewedStatus = "CORRECTED";
  }

  if (entries.length > 0) {
    classification.reviewerCorrections.push(...entries);
  }
  await classification.save();

  res.status(200).json({
    success: true,
    message: "Scenario classification review saved.",
    data: classification,
  });
}
