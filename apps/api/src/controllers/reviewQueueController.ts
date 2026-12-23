import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { ComplianceResult } from "../models/ComplianceResult";
import { OperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { Recording } from "../models/Recording";
import {
  REVIEW_QUEUE_STATUSES,
  ReviewQueueItem,
} from "../models/ReviewQueueItem";
import { ScenarioClassification } from "../models/ScenarioClassification";
import { Transaction } from "../models/Transaction";
import { recordAudit } from "../services/auditService";
import { createNotification } from "../services/notificationService";

const updateSchema = z.object({
  reviewStatus: z.enum(REVIEW_QUEUE_STATUSES).optional(),
  assignedReviewerId: z.string().trim().nullable().optional(),
  assignedReviewerEmail: z.string().trim().nullable().optional(),
  comment: z.string().trim().max(1000).optional(),
});

function ensureDb(res: Response): boolean {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return false;
  }
  return true;
}

export async function syncReviewQueue(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const latestRuns = await ReconstructionRun.aggregate<{
    _id: mongoose.Types.ObjectId;
    attemptNumber: number;
  }>([
    { $match: { status: "COMPLETED" } },
    { $sort: { attemptNumber: -1 } },
    { $group: { _id: "$recordingId", attemptNumber: { $first: "$attemptNumber" } } },
  ]);

  let createdCount = 0;
  let updatedCount = 0;

  for (const run of latestRuns) {
    const txs = await Transaction.find({
      recordingId: run._id,
      reconstructionAttempt: run.attemptNumber,
    });

    for (const tx of txs) {
      const [cls, comp] = await Promise.all([
        ScenarioClassification.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
        ComplianceResult.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
      ]);

      const reasons: string[] = [];
      if (tx.transactionStatus === "AMBIGUOUS" || tx.transactionStatus === "NEEDS_REVIEW") {
        reasons.push(`Transaction status: ${tx.transactionStatus}`);
      }
      if (tx.transactionStatus === "INCOMPLETE") {
        reasons.push("Incomplete transaction");
      }
      if (tx.ambiguityReasons.length > 0) {
        reasons.push("Ambiguous event correlation");
      }
      if (cls && cls.classificationStatus !== "CLASSIFIED") {
        reasons.push(`Scenario classification: ${cls.classificationStatus}`);
      }
      if (
        comp &&
        ["REVIEW_REQUIRED", "POTENTIAL_DEVIATION", "INSUFFICIENT_EVIDENCE"].includes(
          comp.overallStatus
        )
      ) {
        reasons.push(`Compliance result: ${comp.overallStatus}`);
      }

      if (reasons.length === 0) continue;

      const existing = await ReviewQueueItem.findOne({ transactionId: tx._id });
      if (!existing) {
        await ReviewQueueItem.create({
          recordingId: tx.recordingId,
          transactionId: tx._id,
          scenarioId: cls?.scenarioId ?? null,
          complianceStatus: comp?.overallStatus ?? null,
          reasons,
          reviewStatus: "PENDING",
        });
        createdCount += 1;
        await createNotification({
          type: "REVIEW_REQUIRED",
          title: `Review required: ${tx.transactionId}`,
          message: reasons.join("; "),
          entityType: "Transaction",
          entityId: String(tx._id),
        });
      } else if (
        ["PENDING", "ASSIGNED", "IN_REVIEW"].includes(existing.reviewStatus)
      ) {
        existing.reasons = reasons;
        existing.scenarioId = cls?.scenarioId ?? existing.scenarioId ?? null;
        existing.complianceStatus = comp?.overallStatus ?? existing.complianceStatus ?? null;
        await existing.save();
        updatedCount += 1;
      }
    }
  }

  await recordAudit({
    req,
    action: "REVIEW_QUEUE_SYNC",
    entityType: "ReviewQueue",
    updatedValue: { createdCount, updatedCount },
  });

  res.status(200).json({
    success: true,
    message: `Review queue synced: ${createdCount} added, ${updatedCount} updated.`,
    data: { createdCount, updatedCount },
  });
}

export async function listReviewQueue(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const scenarioId =
    typeof req.query.scenarioId === "string" && req.query.scenarioId
      ? req.query.scenarioId
      : undefined;
  const complianceStatus =
    typeof req.query.complianceStatus === "string" && req.query.complianceStatus
      ? req.query.complianceStatus
      : undefined;
  const assignedReviewerEmail =
    typeof req.query.assignedReviewer === "string" && req.query.assignedReviewer
      ? req.query.assignedReviewer
      : undefined;

  const filter: Record<string, unknown> = {};
  if (status) filter.reviewStatus = status;
  if (scenarioId) filter.scenarioId = scenarioId;
  if (complianceStatus) filter.complianceStatus = complianceStatus;
  if (assignedReviewerEmail) filter.assignedReviewerEmail = assignedReviewerEmail;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ReviewQueueItem.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("recordingId", "title recordingDate stationName stationCode gateNumber")
      .populate("transactionId", "transactionId primaryTrainNumber gateNumber direction startTime endTime transactionStatus"),
    ReviewQueueItem.countDocuments(filter),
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

export async function getReviewQueueItem(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, message: "Invalid review item ID." });
    return;
  }

  const item = await ReviewQueueItem.findById(req.params.id);
  if (!item) {
    res.status(404).json({ success: false, message: "Review queue item not found." });
    return;
  }

  const [recording, transaction, classification, compliance] = await Promise.all([
    Recording.findById(item.recordingId),
    Transaction.findById(item.transactionId),
    ScenarioClassification.findOne({ transactionId: item.transactionId }).sort({
      attemptNumber: -1,
    }),
    ComplianceResult.findOne({ transactionId: item.transactionId }).sort({
      attemptNumber: -1,
    }),
  ]);

  const events = transaction
    ? await OperationalEvent.find({ _id: { $in: transaction.eventIds } }).sort({
        "timestamp.start": 1,
      })
    : [];

  res.status(200).json({
    success: true,
    data: { item, recording, transaction, events, classification, compliance },
  });
}

export async function updateReviewQueueItem(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, message: "Invalid review item ID." });
    return;
  }

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid review update payload." });
    return;
  }

  const item = await ReviewQueueItem.findById(req.params.id);
  if (!item) {
    res.status(404).json({ success: false, message: "Review queue item not found." });
    return;
  }

  const previous = {
    reviewStatus: item.reviewStatus,
    assignedReviewerEmail: item.assignedReviewerEmail,
  };

  if (parsed.data.assignedReviewerId !== undefined) {
    item.assignedReviewerId = parsed.data.assignedReviewerId;
  }
  if (parsed.data.assignedReviewerEmail !== undefined) {
    item.assignedReviewerEmail = parsed.data.assignedReviewerEmail;
    if (parsed.data.assignedReviewerEmail && item.reviewStatus === "PENDING") {
      item.reviewStatus = "ASSIGNED";
    }
    await createNotification({
      userId: parsed.data.assignedReviewerId ?? null,
      type: "TRANSACTION_ASSIGNED",
      title: "Review item assigned",
      message: `Transaction review assigned to ${parsed.data.assignedReviewerEmail}.`,
      entityType: "ReviewQueueItem",
      entityId: String(item._id),
    });
  }

  if (parsed.data.reviewStatus) {
    item.reviewStatus = parsed.data.reviewStatus;
    item.latestComment = parsed.data.comment ?? item.latestComment ?? null;
    item.decisionHistory.push({
      decision: parsed.data.reviewStatus,
      comment: parsed.data.comment ?? null,
      reviewerId: req.user?.id ?? null,
      reviewerEmail: req.user?.email ?? null,
      timestamp: new Date(),
    });

    if (
      ["APPROVED", "CORRECTED", "REJECTED", "NEEDS_MORE_INFORMATION"].includes(
        parsed.data.reviewStatus
      )
    ) {
      await createNotification({
        type: "REVIEW_COMPLETED",
        title: `Review ${parsed.data.reviewStatus}`,
        message: `Reviewer ${req.user?.email ?? "unknown"} marked item as ${parsed.data.reviewStatus}.`,
        entityType: "ReviewQueueItem",
        entityId: String(item._id),
      });
    }
  } else if (parsed.data.comment) {
    item.latestComment = parsed.data.comment;
  }

  await item.save();

  await recordAudit({
    req,
    action: "REVIEW_DECISION",
    entityType: "ReviewQueueItem",
    entityId: String(item._id),
    previousValue: previous,
    updatedValue: {
      reviewStatus: item.reviewStatus,
      assignedReviewerEmail: item.assignedReviewerEmail,
    },
    reason: parsed.data.comment ?? null,
  });

  res.status(200).json({
    success: true,
    message: `Review item updated to ${item.reviewStatus}.`,
    data: item,
  });
}
