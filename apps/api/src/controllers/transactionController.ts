import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { ExtractionRun } from "../models/ExtractionRun";
import { OperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { Recording } from "../models/Recording";
import { ScenarioClassification } from "../models/ScenarioClassification";
import {
  REVIEW_STATUSES,
  TRANSACTION_STATUSES,
  Transaction,
  type ITransactionAuditEntry,
} from "../models/Transaction";
import {
  reconstructTransactionsFromEvents,
  type CorrelatableEvent,
} from "../services/transactionReconstructor";

const updateTransactionSchema = z.object({
  primaryTrainNumber: z.string().trim().max(20).nullable().optional(),
  gateNumber: z.string().trim().max(20).nullable().optional(),
  direction: z.enum(["UP", "DN"]).nullable().optional(),
  transactionStatus: z.enum(TRANSACTION_STATUSES).optional(),
  reviewStatus: z.enum(REVIEW_STATUSES).optional(),
  addEventId: z.string().trim().optional(),
  removeEventId: z.string().trim().optional(),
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

export async function reconstructTransactions(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid recording ID format." });
    return;
  }

  const recording = await Recording.findById(id);
  if (!recording) {
    res.status(404).json({ success: false, message: "Recording not found." });
    return;
  }

  const latestExtraction = await ExtractionRun.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ attemptNumber: -1 });

  if (!latestExtraction) {
    res.status(400).json({
      success: false,
      message:
        "No completed extraction found for this recording. Please extract operational events first.",
    });
    return;
  }

  const events = await OperationalEvent.find({
    recordingId: recording._id,
    extractionAttempt: latestExtraction.attemptNumber,
  }).sort({ "timestamp.start": 1 });

  if (events.length === 0) {
    res.status(400).json({
      success: false,
      message: "No operational events available to reconstruct transactions.",
    });
    return;
  }

  const latestRun = await ReconstructionRun.findOne({
    recordingId: recording._id,
  }).sort({ attemptNumber: -1 });
  const nextAttempt = (latestRun?.attemptNumber ?? 0) + 1;

  try {
    const correlatable: CorrelatableEvent[] = events.map((ev) => ({
      _id: ev._id as mongoose.Types.ObjectId,
      eventType: ev.eventType,
      speakerId: ev.speakerId,
      speakerRole: ev.speakerRole,
      entities: {
        trainNumber: ev.entities.trainNumber,
        gateNumber: ev.entities.gateNumber,
        direction: ev.entities.direction,
        masterPN: ev.entities.masterPN,
        gatePN: ev.entities.gatePN,
        stationName: ev.entities.stationName,
        stationCode: ev.entities.stationCode,
      },
      timestamp: {
        start: ev.timestamp.start,
        end: ev.timestamp.end,
      },
      evidenceText: ev.evidenceText,
      extractionStatus: ev.extractionStatus,
    }));

    const { transactions, unassigned } = reconstructTransactionsFromEvents(
      correlatable,
      nextAttempt
    );

    const txDocs = transactions.map((tx) => ({
      recordingId: recording._id,
      transactionId: tx.transactionId,
      reconstructionAttempt: nextAttempt,
      transactionStatus: tx.transactionStatus,
      primaryTrainNumber: tx.primaryTrainNumber,
      gateNumber: tx.gateNumber,
      direction: tx.direction,
      stationName: tx.stationName,
      stationCode: tx.stationCode,
      eventIds: tx.events.map((e) => e._id),
      eventSequence: tx.events.map((e, idx) => ({
        eventId: e._id,
        order: idx + 1,
        start: e.timestamp.start,
        end: e.timestamp.end,
        eventType: e.eventType,
        speakerRole: e.speakerRole,
      })),
      startTime: tx.startTime,
      endTime: tx.endTime,
      correlationConfidence: tx.correlationConfidence,
      correlationStrength: tx.correlationStrength,
      correlationEvidence: tx.correlationEvidence,
      ambiguityReasons: tx.ambiguityReasons,
      reviewStatus: "NOT_REVIEWED" as const,
      originalAiSnapshot: {
        eventIds: tx.events.map((e) => e._id),
        primaryTrainNumber: tx.primaryTrainNumber,
        gateNumber: tx.gateNumber,
        direction: tx.direction,
        transactionStatus: tx.transactionStatus,
      },
      auditHistory: [],
    }));

    const savedTransactions =
      txDocs.length > 0 ? await Transaction.insertMany(txDocs) : [];

    const run = await ReconstructionRun.create({
      recordingId: recording._id,
      attemptNumber: nextAttempt,
      status: "COMPLETED",
      method: "deterministic-correlation-v1",
      transactionCount: savedTransactions.length,
      unassignedEventIds: unassigned.map((u) => u.event._id),
      unassignedDetails: unassigned.map((u) => ({
        eventId: u.event._id,
        reason: u.reason,
      })),
    });

    recording.reconstructionStatus = "COMPLETED";
    await recording.save();

    res.status(200).json({
      success: true,
      message: `Reconstructed ${savedTransactions.length} transaction(s); ${unassigned.length} unassigned event(s).`,
      data: {
        run,
        transactionCount: savedTransactions.length,
        unassignedCount: unassigned.length,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Transaction reconstruction failed.";
    await ReconstructionRun.create({
      recordingId: recording._id,
      attemptNumber: nextAttempt,
      status: "FAILED",
      method: "deterministic-correlation-v1",
      transactionCount: 0,
      unassignedEventIds: [],
      unassignedDetails: [],
      errorMessage: message,
    });
    res.status(500).json({ success: false, message });
  }
}

export async function getRecordingTransactions(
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
    res.status(200).json({
      success: true,
      data: {
        run: null,
        transactions: [],
        unassigned: [],
      },
    });
    return;
  }

  const [transactions, unassignedEvents] = await Promise.all([
    Transaction.find({
      recordingId: id,
      reconstructionAttempt: latestRun.attemptNumber,
    })
      .sort({ startTime: 1 })
      .populate("eventIds"),
    OperationalEvent.find({
      _id: { $in: latestRun.unassignedEventIds },
    }).sort({ "timestamp.start": 1 }),
  ]);

  const reasonMap = new Map(
    latestRun.unassignedDetails.map((d) => [String(d.eventId), d.reason])
  );

  res.status(200).json({
    success: true,
    data: {
      run: latestRun,
      transactions,
      unassigned: unassignedEvents.map((ev) => ({
        event: ev,
        reason: reasonMap.get(String(ev._id)) ?? "Unassigned during correlation.",
      })),
    },
  });
}

export async function listAllTransactions(
  _req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  // Return latest attempt per recording
  const latestRuns = await ReconstructionRun.aggregate<{
    _id: mongoose.Types.ObjectId;
    attemptNumber: number;
  }>([
    { $match: { status: "COMPLETED" } },
    { $sort: { attemptNumber: -1 } },
    {
      $group: {
        _id: "$recordingId",
        attemptNumber: { $first: "$attemptNumber" },
      },
    },
  ]);

  if (latestRuns.length === 0) {
    res.status(200).json({ success: true, data: [] });
    return;
  }

  const transactions = await Transaction.find({
    $or: latestRuns.map((r) => ({
      recordingId: r._id,
      reconstructionAttempt: r.attemptNumber,
    })),
  })
    .sort({ createdAt: -1 })
    .populate("recordingId", "title originalFilename recordingDate stationName stationCode gateNumber");

  res.status(200).json({ success: true, data: transactions });
}

export async function getTransactionById(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const transaction = await Transaction.findById(transactionId)
    .populate("recordingId", "title originalFilename recordingDate stationName stationCode gateNumber")
    .populate("eventIds");

  if (!transaction) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  res.status(200).json({ success: true, data: transaction });
}

export async function getUnassignedEvents(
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
    res.status(200).json({ success: true, data: [] });
    return;
  }

  const events = await OperationalEvent.find({
    _id: { $in: latestRun.unassignedEventIds },
  }).sort({ "timestamp.start": 1 });

  const reasonMap = new Map(
    latestRun.unassignedDetails.map((d) => [String(d.eventId), d.reason])
  );

  res.status(200).json({
    success: true,
    data: events.map((ev) => ({
      event: ev,
      reason: reasonMap.get(String(ev._id)) ?? "Unassigned during correlation.",
    })),
  });
}

/**
 * Audited human review/correction endpoint for reconstructed transactions.
 * NOTE: Authentication/RBAC middleware should be added before production.
 */
export async function updateTransaction(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { transactionId } = req.params;
  if (!isValidObjectId(transactionId)) {
    res.status(400).json({ success: false, message: "Invalid transaction ID format." });
    return;
  }

  const parsed = updateTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid transaction update payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const transaction = await Transaction.findById(transactionId);
  if (!transaction) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  const now = new Date();
  const note = parsed.data.note ?? null;
  const auditEntries: ITransactionAuditEntry[] = [];

  if (parsed.data.primaryTrainNumber !== undefined) {
    const nextVal = parsed.data.primaryTrainNumber || null;
    if (nextVal !== (transaction.primaryTrainNumber ?? null)) {
      auditEntries.push({
        action: "UPDATE_FIELD",
        field: "primaryTrainNumber",
        originalValue: transaction.primaryTrainNumber ?? null,
        correctedValue: nextVal,
        note,
        timestamp: now,
      });
      transaction.primaryTrainNumber = nextVal;
    }
  }

  if (parsed.data.gateNumber !== undefined) {
    const nextVal = parsed.data.gateNumber || null;
    if (nextVal !== (transaction.gateNumber ?? null)) {
      auditEntries.push({
        action: "UPDATE_FIELD",
        field: "gateNumber",
        originalValue: transaction.gateNumber ?? null,
        correctedValue: nextVal,
        note,
        timestamp: now,
      });
      transaction.gateNumber = nextVal;
    }
  }

  if (parsed.data.direction !== undefined) {
    const nextVal = parsed.data.direction || null;
    if (nextVal !== (transaction.direction ?? null)) {
      auditEntries.push({
        action: "UPDATE_FIELD",
        field: "direction",
        originalValue: transaction.direction ?? null,
        correctedValue: nextVal,
        note,
        timestamp: now,
      });
      transaction.direction = nextVal;
    }
  }

  if (
    parsed.data.transactionStatus &&
    parsed.data.transactionStatus !== transaction.transactionStatus
  ) {
    auditEntries.push({
      action: "UPDATE_STATUS",
      field: "transactionStatus",
      originalValue: transaction.transactionStatus,
      correctedValue: parsed.data.transactionStatus,
      note,
      timestamp: now,
    });
    transaction.transactionStatus = parsed.data.transactionStatus;
  }

  if (parsed.data.addEventId && isValidObjectId(parsed.data.addEventId)) {
    const event = await OperationalEvent.findOne({
      _id: parsed.data.addEventId,
      recordingId: transaction.recordingId,
    });
    if (!event) {
      res.status(404).json({
        success: false,
        message: "Event not found in the same recording.",
      });
      return;
    }
    const alreadyExists = transaction.eventIds.some(
      (id) => String(id) === String(event._id)
    );
    if (!alreadyExists) {
      transaction.eventIds.push(event._id as mongoose.Types.ObjectId);
      auditEntries.push({
        action: "ADD_EVENT",
        field: "eventIds",
        originalValue: null,
        correctedValue: String(event._id),
        note,
        timestamp: now,
      });

      // Remove from latest run's unassigned list if present
      await ReconstructionRun.updateOne(
        {
          recordingId: transaction.recordingId,
          attemptNumber: transaction.reconstructionAttempt,
        },
        {
          $pull: {
            unassignedEventIds: event._id,
            unassignedDetails: { eventId: event._id },
          },
        }
      );
    }
  }

  if (parsed.data.removeEventId && isValidObjectId(parsed.data.removeEventId)) {
    const targetId = parsed.data.removeEventId;
    const before = transaction.eventIds.length;
    transaction.eventIds = transaction.eventIds.filter(
      (id) => String(id) !== targetId
    );
    if (transaction.eventIds.length < before) {
      auditEntries.push({
        action: "REMOVE_EVENT",
        field: "eventIds",
        originalValue: targetId,
        correctedValue: null,
        note,
        timestamp: now,
      });

      await ReconstructionRun.updateOne(
        {
          recordingId: transaction.recordingId,
          attemptNumber: transaction.reconstructionAttempt,
        },
        {
          $addToSet: { unassignedEventIds: new mongoose.Types.ObjectId(targetId) },
          $push: {
            unassignedDetails: {
              eventId: new mongoose.Types.ObjectId(targetId),
              reason: note || "Removed from transaction during human review.",
            },
          },
        }
      );
    }
  }

  // Recompute chronological sequence when event membership changed
  if (parsed.data.addEventId || parsed.data.removeEventId) {
    const refreshed = await OperationalEvent.find({
      _id: { $in: transaction.eventIds },
    }).sort({ "timestamp.start": 1 });

    transaction.eventSequence = refreshed.map((e, idx) => ({
      eventId: e._id as mongoose.Types.ObjectId,
      order: idx + 1,
      start: e.timestamp.start,
      end: e.timestamp.end,
      eventType: e.eventType,
      speakerRole: e.speakerRole,
    }));

    if (refreshed.length > 0) {
      transaction.startTime = Math.min(...refreshed.map((e) => e.timestamp.start));
      transaction.endTime = Math.max(...refreshed.map((e) => e.timestamp.end));
    }
  }

  if (
    parsed.data.reviewStatus &&
    parsed.data.reviewStatus !== transaction.reviewStatus
  ) {
    auditEntries.push({
      action: "REVIEW_STATUS",
      field: "reviewStatus",
      originalValue: transaction.reviewStatus,
      correctedValue: parsed.data.reviewStatus,
      note,
      timestamp: now,
    });
    transaction.reviewStatus = parsed.data.reviewStatus;
  } else if (auditEntries.length > 0 && transaction.reviewStatus === "NOT_REVIEWED") {
    transaction.reviewStatus = "CORRECTED";
  }

  if (auditEntries.length > 0) {
    transaction.auditHistory.push(...auditEntries);
  }
  await transaction.save();

  if (auditEntries.length > 0) {
    await ScenarioClassification.updateMany(
      { transactionId: transaction._id, isStale: false },
      { $set: { isStale: true } }
    );
  }

  const populated = await Transaction.findById(transaction._id).populate("eventIds");

  res.status(200).json({
    success: true,
    message: "Transaction updated with audit history.",
    data: populated,
  });
}
