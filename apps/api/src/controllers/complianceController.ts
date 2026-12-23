import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { SCENARIO_IDS } from "../config/scenarioDefinitions";
import {
  COMPLIANCE_STATUSES,
  ComplianceResult,
} from "../models/ComplianceResult";
import { OperationalEvent } from "../models/OperationalEvent";
import { RailwayRule } from "../models/RailwayRule";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { Recording } from "../models/Recording";
import { ScenarioClassification } from "../models/ScenarioClassification";
import { Transaction, type ITransaction } from "../models/Transaction";
import { evaluateTransactionCompliance } from "../services/complianceEngine";

const listResultsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(COMPLIANCE_STATUSES).optional(),
  scenarioId: z.enum(SCENARIO_IDS).optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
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

async function runEvaluationForTransaction(tx: ITransaction) {
  const [recording, classification, events, rules, latestResult] =
    await Promise.all([
      Recording.findById(tx.recordingId),
      ScenarioClassification.findOne({ transactionId: tx._id }).sort({
        attemptNumber: -1,
      }),
      OperationalEvent.find({ _id: { $in: tx.eventIds } }).sort({
        "timestamp.start": 1,
      }),
      RailwayRule.find({ enabled: true, verificationStatus: { $ne: "INACTIVE" } }),
      ComplianceResult.findOne({ transactionId: tx._id }).sort({
        attemptNumber: -1,
      }),
    ]);

  const evalOutput = evaluateTransactionCompliance({
    scenarioId: classification?.scenarioId ?? null,
    classificationStatus: classification?.classificationStatus ?? "UNCLASSIFIED",
    transactionStatus: tx.transactionStatus,
    events: events.map((e) => ({
      _id: e._id as mongoose.Types.ObjectId,
      eventType: e.eventType,
      speakerRole: e.speakerRole,
      entities: {
        trainNumber: e.entities.trainNumber,
        gateNumber: e.entities.gateNumber,
        direction: e.entities.direction,
        masterPN: e.entities.masterPN,
        gatePN: e.entities.gatePN,
      },
      timestamp: { start: e.timestamp.start, end: e.timestamp.end },
      evidenceText: e.evidenceText,
    })),
    rules,
    railwayZone: recording?.railwayZone ?? null,
    railwayDivision: recording?.railwayDivision ?? null,
    stationCode: tx.stationCode ?? recording?.stationCode ?? null,
    gateNormalState: classification?.gateNormalStateInput ?? null,
    evaluationDate: new Date(),
  });

  const nextAttempt = (latestResult?.attemptNumber ?? 0) + 1;

  return ComplianceResult.create({
    transactionId: tx._id,
    recordingId: tx.recordingId,
    scenarioId: classification?.scenarioId ?? null,
    attemptNumber: nextAttempt,
    ruleSetVersion: evalOutput.ruleSetVersion,
    applicableRuleIds: evalOutput.applicableRuleIds,
    overallStatus: evalOutput.overallStatus,
    individualRuleResults: evalOutput.individualRuleResults,
    passedChecks: evalOutput.passedChecks,
    failedChecks: evalOutput.failedChecks,
    reviewRequiredChecks: evalOutput.reviewRequiredChecks,
    missingEvidence: evalOutput.missingEvidence,
    contradictoryEvidence: evalOutput.contradictoryEvidence,
    limitations: evalOutput.limitations,
    evaluationSummary: evalOutput.evaluationSummary,
    evaluatedAt: new Date(),
    evaluatedBy: "deterministic-rule-engine-v1",
  });
}

export async function evaluateTransaction(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const tx = await Transaction.findById(transactionId);
  if (!tx) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  const result = await runEvaluationForTransaction(tx);

  res.status(200).json({
    success: true,
    message: `Compliance evaluation finished: ${result.overallStatus}.`,
    data: result,
  });
}

export async function getTransactionCompliance(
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
    ComplianceResult.findOne({ transactionId }).sort({ attemptNumber: -1 }),
    ComplianceResult.countDocuments({ transactionId }),
  ]);

  res.status(200).json({
    success: true,
    data: { latest, historyCount },
  });
}

export async function evaluateRecordingCompliance(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid recording ID format." });
    return;
  }

  const latestRun = await ReconstructionRun.findOne({
    recordingId: id,
    status: "COMPLETED",
  }).sort({ attemptNumber: -1 });

  if (!latestRun) {
    res.status(400).json({
      success: false,
      message: "No reconstructed transactions found for this recording.",
    });
    return;
  }

  const transactions = await Transaction.find({
    recordingId: id,
    reconstructionAttempt: latestRun.attemptNumber,
  }).sort({ startTime: 1 });

  const results = [];
  for (const tx of transactions) {
    results.push(await runEvaluationForTransaction(tx));
  }

  res.status(200).json({
    success: true,
    message: `Evaluated compliance for ${results.length} transaction(s).`,
    data: results,
  });
}

export async function listComplianceResults(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const parsed = listResultsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { page, limit, status, scenarioId, fromDate, toDate } = parsed.data;
  const filter: Record<string, unknown> = {};

  if (status) filter.overallStatus = status;
  if (scenarioId) filter.scenarioId = scenarioId;
  if (fromDate || toDate) {
    const range: Record<string, Date> = {};
    if (fromDate && !Number.isNaN(Date.parse(fromDate))) range.$gte = new Date(fromDate);
    if (toDate && !Number.isNaN(Date.parse(toDate))) {
      const end = new Date(toDate);
      end.setUTCHours(23, 59, 59, 999);
      range.$lte = end;
    }
    if (Object.keys(range).length > 0) filter.evaluatedAt = range;
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ComplianceResult.find(filter)
      .sort({ evaluatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("transactionId", "transactionId primaryTrainNumber gateNumber direction")
      .populate("recordingId", "title stationName stationCode gateNumber"),
    ComplianceResult.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
}

export async function getComplianceResultById(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { resultId } = req.params;
  if (!isValidObjectId(resultId)) {
    res.status(400).json({ success: false, message: "Invalid compliance result ID." });
    return;
  }

  const result = await ComplianceResult.findById(resultId)
    .populate("transactionId", "transactionId primaryTrainNumber gateNumber direction")
    .populate("recordingId", "title originalFilename stationName stationCode gateNumber");

  if (!result) {
    res.status(404).json({ success: false, message: "Compliance result not found." });
    return;
  }

  res.status(200).json({ success: true, data: result });
}
