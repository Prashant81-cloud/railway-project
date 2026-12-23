import type { Request, Response } from "express";
import { getDatabaseStatus } from "../config/db";
import { SCENARIO_DEFINITIONS } from "../config/scenarioDefinitions";
import { ComplianceResult } from "../models/ComplianceResult";
import { OperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { Recording } from "../models/Recording";
import { ReviewQueueItem } from "../models/ReviewQueueItem";
import { ScenarioClassification } from "../models/ScenarioClassification";
import { Transaction } from "../models/Transaction";

function buildDateFilter(fromDate?: string, toDate?: string, field = "createdAt") {
  const range: Record<string, Date> = {};
  if (fromDate && !Number.isNaN(Date.parse(fromDate))) {
    range.$gte = new Date(fromDate);
  }
  if (toDate && !Number.isNaN(Date.parse(toDate))) {
    const end = new Date(toDate);
    end.setUTCHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return Object.keys(range).length > 0 ? { [field]: range } : {};
}

export async function getDashboardStats(req: Request, res: Response): Promise<void> {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return;
  }

  const fromDate = typeof req.query.fromDate === "string" ? req.query.fromDate : undefined;
  const toDate = typeof req.query.toDate === "string" ? req.query.toDate : undefined;
  const recFilter = buildDateFilter(fromDate, toDate, "recordingDate");

  const [recAgg, latestRuns, clsAgg, compAgg, reviewAgg] = await Promise.all([
    Recording.aggregate<{ _id: string; count: number }>([
      { $match: recFilter },
      { $group: { _id: "$processingStatus", count: { $sum: 1 } } },
    ]),
    ReconstructionRun.aggregate<{ _id: unknown; attemptNumber: number }>([
      { $match: { status: "COMPLETED" } },
      { $sort: { attemptNumber: -1 } },
      { $group: { _id: "$recordingId", attemptNumber: { $first: "$attemptNumber" } } },
    ]),
    ScenarioClassification.aggregate<{ _id: string | null; count: number }>([
      { $match: { isStale: false, classificationStatus: "CLASSIFIED" } },
      { $group: { _id: "$scenarioId", count: { $sum: 1 } } },
    ]),
    ComplianceResult.aggregate<{ _id: unknown; status: string }>([
      { $sort: { attemptNumber: -1 } },
      { $group: { _id: "$transactionId", status: { $first: "$overallStatus" } } },
    ]),
    ReviewQueueItem.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$reviewStatus", count: { $sum: 1 } } },
    ]),
  ]);

  const recordingByStatus: Record<string, number> = {};
  let totalRecordings = 0;
  for (const r of recAgg) {
    recordingByStatus[r._id] = r.count;
    totalRecordings += r.count;
  }

  let totalTransactions = 0;
  if (latestRuns.length > 0) {
    totalTransactions = await Transaction.countDocuments({
      $or: latestRuns.map((r) => ({
        recordingId: r._id,
        reconstructionAttempt: r.attemptNumber,
      })),
    });
  }

  const scenarioCounts = new Map<string, number>();
  let totalClassified = 0;
  for (const c of clsAgg) {
    if (c._id) {
      scenarioCounts.set(c._id, c.count);
      totalClassified += c.count;
    }
  }

  const complianceCounts: Record<string, number> = {
    COMPLIANT: 0,
    POTENTIAL_DEVIATION: 0,
    REVIEW_REQUIRED: 0,
    INSUFFICIENT_EVIDENCE: 0,
    NOT_EVALUATED: 0,
  };
  for (const c of compAgg) {
    complianceCounts[c.status] = (complianceCounts[c.status] ?? 0) + 1;
  }

  const reviewByStatus: Record<string, number> = {};
  let pendingReviews = 0;
  let completedReviews = 0;
  for (const r of reviewAgg) {
    reviewByStatus[r._id] = r.count;
    if (["PENDING", "ASSIGNED", "IN_REVIEW", "NEEDS_MORE_INFORMATION"].includes(r._id)) {
      pendingReviews += r.count;
    } else {
      completedReviews += r.count;
    }
  }

  res.status(200).json({
    success: true,
    data: {
      totals: {
        recordings: totalRecordings,
        processedRecordings:
          (recordingByStatus.COMPLETED ?? 0) +
          (recordingByStatus.READY_FOR_PROCESSING ?? 0),
        awaitingProcessing:
          (recordingByStatus.UPLOADED ?? 0) + (recordingByStatus.VALIDATING ?? 0),
        failedRecordings: recordingByStatus.FAILED ?? 0,
        transactions: totalTransactions,
        classifiedTransactions: totalClassified,
        awaitingReview: pendingReviews,
        compliant: complianceCounts.COMPLIANT,
        potentialDeviations: complianceCounts.POTENTIAL_DEVIATION,
        reviewRequired: complianceCounts.REVIEW_REQUIRED,
        insufficientEvidence: complianceCounts.INSUFFICIENT_EVIDENCE,
        notEvaluated: complianceCounts.NOT_EVALUATED,
      },
      charts: {
        recordingProcessing: Object.entries(recordingByStatus).map(
          ([status, count]) => ({ status, count })
        ),
        scenarioDistribution: SCENARIO_DEFINITIONS.map((def) => ({
          scenarioId: def.scenarioId,
          name: def.scenarioName,
          count: scenarioCounts.get(def.scenarioId) ?? 0,
        })),
        complianceDistribution: Object.entries(complianceCounts).map(
          ([status, count]) => ({ status, count })
        ),
        reviewQueue: [
          { label: "Pending", count: pendingReviews },
          { label: "Completed", count: completedReviews },
        ],
      },
    },
  });
}

export async function globalSearch(req: Request, res: Response): Promise<void> {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return;
  }

  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const skip = (page - 1) * limit;

  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rx = esc ? new RegExp(esc, "i") : null;

  const recFilter = rx
    ? {
        $or: [
          { title: rx },
          { originalFilename: rx },
          { stationName: rx },
          { stationCode: rx },
          { gateNumber: rx },
        ],
      }
    : {};

  const txFilter = rx
    ? {
        $or: [
          { transactionId: rx },
          { primaryTrainNumber: rx },
          { gateNumber: rx },
          { stationName: rx },
          { stationCode: rx },
        ],
      }
    : {};

  const eventFilter = rx
    ? {
        $or: [
          { "entities.masterPN": rx },
          { "entities.gatePN": rx },
          { "entities.trainNumber": rx },
          { "entities.gateNumber": rx },
        ],
      }
    : {};

  const [recordings, transactions, events] = await Promise.all([
    Recording.find(recFilter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Transaction.find(txFilter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    rx ? OperationalEvent.find(eventFilter).sort({ createdAt: -1 }).limit(limit) : Promise.resolve([]),
  ]);

  res.status(200).json({
    success: true,
    data: { recordings, transactions, events, page, limit },
  });
}
