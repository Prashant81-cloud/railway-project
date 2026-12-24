import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { ComplianceResult } from "../models/ComplianceResult";
import { Diarization } from "../models/Diarization";
import { ExtractionRun } from "../models/ExtractionRun";
import { OperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { ReviewQueueItem } from "../models/ReviewQueueItem";
import { ScenarioClassification } from "../models/ScenarioClassification";
import { Transaction } from "../models/Transaction";
import {
  PROCESSING_STATUSES,
  Recording,
  type ProcessingStatus,
} from "../models/Recording";
import { Speaker } from "../models/Speaker";
import { Transcription } from "../models/Transcription";
import { prepareAudioWithAiService } from "../services/aiServiceClient";
import { recordAudit } from "../services/auditService";
import { createNotification } from "../services/notificationService";
import { runFullPipelineInBackground } from "../services/pipelineService";
import { storageService } from "../services/storageService";
import { validateAudioFile } from "../utils/audioValidation";

const optionalTrimmed = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null));

const createRecordingSchema = z
  .object({
    title: z.string().trim().min(1, "Recording title is required.").max(200),
    recordingDate: z
      .string()
      .trim()
      .min(1, "Recording date is required.")
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: "Recording date must be a valid date.",
      }),
    stationName: optionalTrimmed(120),
    stationCode: optionalTrimmed(20),
    gateNumber: optionalTrimmed(40),
    railwayZone: optionalTrimmed(80),
    railwayDivision: optionalTrimmed(80),
    sourceIdentifier: optionalTrimmed(120),
    description: optionalTrimmed(1000),
    recordingStartTime: optionalTrimmed(40),
    recordingEndTime: optionalTrimmed(40),
  })
  .refine((data) => Boolean(data.stationName || data.stationCode), {
    message: "Provide at least a station name or station code.",
    path: ["stationName"],
  });

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional(),
  status: z.enum(PROCESSING_STATUSES).optional(),
  station: z.string().trim().max(120).optional(),
  gateNumber: z.string().trim().max(40).optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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

export async function createRecording(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) {
    await storageService.removeTempFile(req.file?.path);
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({
      success: false,
      message: "Please attach an audio file under the 'audio' field.",
    });
    return;
  }

  let storedStorageKey: string | null = null;

  try {
    const parsedMeta = createRecordingSchema.safeParse(req.body);
    if (!parsedMeta.success) {
      await storageService.removeTempFile(file.path);
      res.status(400).json({
        success: false,
        message: "Validation failed for recording metadata.",
        errors: parsedMeta.error.flatten().fieldErrors,
      });
      return;
    }

    const validation = await validateAudioFile(file.path, file.originalname);
    if (!validation.valid || !validation.extension || !validation.canonicalMimeType) {
      await storageService.removeTempFile(file.path);
      res.status(400).json({
        success: false,
        message: validation.error ?? "Invalid audio file.",
      });
      return;
    }

    const stored = await storageService.saveOriginalFromTemp(
      file.path,
      validation.extension
    );
    storedStorageKey = stored.storageKey;

    const meta = parsedMeta.data;
    const recording = await Recording.create({
      title: meta.title,
      originalFilename: file.originalname,
      storedFilename: stored.storedFilename,
      storageKey: stored.storageKey,
      mimeType: validation.canonicalMimeType,
      fileExtension: validation.extension,
      fileSize: stored.size,
      recordingDate: new Date(meta.recordingDate),
      stationName: meta.stationName,
      stationCode: meta.stationCode,
      gateNumber: meta.gateNumber,
      railwayZone: meta.railwayZone,
      railwayDivision: meta.railwayDivision,
      sourceIdentifier: meta.sourceIdentifier,
      description: meta.description,
      recordingStartTime: meta.recordingStartTime,
      recordingEndTime: meta.recordingEndTime,
      durationSeconds: null,
      metadataSource: "USER_UPLOAD",
      processingStatus: "PROCESSING",
      processingError: null,
    });

    res.status(201).json({
      success: true,
      message: "Recording uploaded. Full AI pipeline started automatically.",
      data: recording,
    });
    void recordAudit({
      req,
      action: "RECORDING_UPLOADED",
      entityType: "Recording",
      entityId: String(recording._id),
      updatedValue: { title: recording.title, originalFilename: recording.originalFilename },
    });
    // Kick off full end-to-end pipeline in the background without blocking upload response
    const uploadLanguage =
      req.body?.language === "hi" || req.body?.language === "en"
        ? (req.body.language as "en" | "hi")
        : undefined;
    setImmediate(() => {
      void runFullPipelineInBackground(
        String(recording._id),
        req.user,
        uploadLanguage
      );
    });
  } catch (error) {
    await storageService.removeTempFile(file.path);
    if (storedStorageKey) {
      await storageService.deleteFile(storedStorageKey).catch(() => {});
    }
    console.error("[recordings:create]", error instanceof Error ? error.message : error);
    res.status(500).json({
      success: false,
      message: "Failed to save recording.",
    });
  }
}

export async function listRecordings(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { page, limit, search, status, station, gateNumber, fromDate, toDate } =
    parsed.data;

  const filter: Record<string, unknown> = {};

  if (status) {
    filter.processingStatus = status;
  }

  if (station) {
    const regex = new RegExp(escapeRegex(station), "i");
    filter.$and = [
      ...((filter.$and as unknown[]) ?? []),
      { $or: [{ stationName: regex }, { stationCode: regex }] },
    ];
  }

  if (gateNumber) {
    filter.gateNumber = new RegExp(escapeRegex(gateNumber), "i");
  }

  if (fromDate || toDate) {
    const dateRange: Record<string, Date> = {};
    if (fromDate && !Number.isNaN(Date.parse(fromDate))) {
      dateRange.$gte = new Date(fromDate);
    }
    if (toDate && !Number.isNaN(Date.parse(toDate))) {
      const end = new Date(toDate);
      end.setUTCHours(23, 59, 59, 999);
      dateRange.$lte = end;
    }
    if (Object.keys(dateRange).length > 0) {
      filter.recordingDate = dateRange;
    }
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$and = [
      ...((filter.$and as unknown[]) ?? []),
      {
        $or: [
          { title: regex },
          { originalFilename: regex },
          { stationName: regex },
          { stationCode: regex },
          { gateNumber: regex },
        ],
      },
    ];
  }

  const skip = (page - 1) * limit;

  const [items, total, statusAgg] = await Promise.all([
    Recording.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Recording.countDocuments(filter),
    Recording.aggregate<{ _id: ProcessingStatus; count: number }>([
      { $group: { _id: "$processingStatus", count: { $sum: 1 } } },
    ]),
  ]);

  const counts: Record<string, number> = {
    total: 0,
    READY_FOR_PROCESSING: 0,
    PROCESSING: 0,
    FAILED: 0,
    REVIEW_REQUIRED: 0,
  };

  for (const row of statusAgg) {
    counts.total += row.count;
    counts[row._id] = row.count;
  }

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
      summary: {
        total: counts.total,
        readyForProcessing: counts.READY_FOR_PROCESSING,
        processing: counts.PROCESSING,
        failed: counts.FAILED,
        reviewRequired: counts.REVIEW_REQUIRED,
      },
    },
  });
}

export async function getRecordingById(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid recording ID format.",
    });
    return;
  }

  const recording = await Recording.findById(id);
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: recording,
  });
}

export async function streamRecordingAudio(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid recording ID format.",
    });
    return;
  }

  const recording = await Recording.findById(id);
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  let stat;
  try {
    stat = await storageService.getFileStat(recording.storageKey);
  } catch {
    res.status(400).json({
      success: false,
      message: "Invalid audio storage reference.",
    });
    return;
  }

  if (!stat) {
    res.status(404).json({
      success: false,
      message: "Audio file not found in storage.",
    });
    return;
  }

  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", recording.mimeType);
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${recording.originalFilename.replace(/"/g, "")}"`
  );

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
      return;
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start >= totalSize ||
      end < start ||
      end >= totalSize
    ) {
      res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    res.setHeader("Content-Length", String(chunkSize));

    const stream = storageService.createReadStream(recording.storageKey, {
      start,
      end,
    });
    stream.on("error", () => {
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: "Audio streaming failed." });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
    return;
  }

  res.status(200);
  res.setHeader("Content-Length", String(totalSize));
  const stream = storageService.createReadStream(recording.storageKey);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: "Audio streaming failed." });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
}

export async function prepareRecordingAudio(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid recording ID format.",
    });
    return;
  }

  const recording = await Recording.findById(id);
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  const stat = await storageService.getFileStat(recording.storageKey);
  if (!stat) {
    recording.processingStatus = "FAILED";
    recording.processingError = "Original audio file is missing from storage.";
    await recording.save();
    res.status(404).json({
      success: false,
      message: "Original audio file is missing from storage.",
    });
    return;
  }

  recording.processingStatus = "PROCESSING";
  recording.processingError = null;
  await recording.save();

  let newPreparedKey: string | null = null;
  const previousPreparedKey = recording.preparedAudioStorageKey;

  try {
    const originalPath = storageService.resolveSafePath(recording.storageKey);
    const prepared = await prepareAudioWithAiService(
      originalPath,
      recording.originalFilename,
      recording.mimeType
    );

    const saved = await storageService.savePreparedBuffer(
      prepared.wavBuffer,
      String(recording._id)
    );
    newPreparedKey = saved.storageKey;

    recording.durationSeconds =
      prepared.original.duration_seconds ?? recording.durationSeconds ?? null;
    recording.preparedAudioStorageKey = saved.storageKey;
    recording.preparedAudioFormat = prepared.prepared_format;
    recording.preparedAudioSampleRate = prepared.prepared.sample_rate;
    recording.preparedAudioChannels = prepared.prepared.channels;
    recording.preparedAudioDurationSeconds = prepared.prepared.duration_seconds;
    recording.preparedAudioSize = saved.size;
    recording.lastPreparedAt = new Date();
    recording.processingStatus = "READY_FOR_PROCESSING";
    recording.processingError = null;
    await recording.save();

    if (previousPreparedKey && previousPreparedKey !== saved.storageKey) {
      await storageService.deleteFile(previousPreparedKey).catch(() => {});
    }

    res.status(200).json({
      success: true,
      message: "Audio prepared successfully (16 kHz mono 16-bit PCM WAV).",
      data: recording,
    });
  } catch (error) {
    if (newPreparedKey) {
      await storageService.deleteFile(newPreparedKey).catch(() => {});
    }
    const message =
      error instanceof Error ? error.message : "Audio preparation failed.";
    recording.processingStatus = "FAILED";
    recording.processingError = message;
    await recording.save();

    res.status(502).json({
      success: false,
      message,
      data: recording,
    });
  }
}

/**
 * Development-only delete endpoint.
 * NOTE: Authentication and RBAC authorisation middleware are NOT implemented yet
 * and must be added before production deployment.
 */
export async function deleteRecording(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid recording ID format.",
    });
    return;
  }

  const recording = await Recording.findById(id);
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  try {
    await storageService.deleteFile(recording.storageKey);
    if (recording.preparedAudioStorageKey) {
      await storageService.deleteFile(recording.preparedAudioStorageKey);
    }
    await Recording.deleteOne({ _id: recording._id });
    await Transcription.deleteMany({ recordingId: recording._id });
    await Diarization.deleteMany({ recordingId: recording._id });
    await Speaker.deleteMany({ recordingId: recording._id });
    await ExtractionRun.deleteMany({ recordingId: recording._id });
    await OperationalEvent.deleteMany({ recordingId: recording._id });
    await ReconstructionRun.deleteMany({ recordingId: recording._id });
    await ScenarioClassification.deleteMany({ recordingId: recording._id });
    await ComplianceResult.deleteMany({ recordingId: recording._id });
    await ReviewQueueItem.deleteMany({ recordingId: recording._id });
    await Transaction.deleteMany({ recordingId: recording._id });
    await recordAudit({
      req,
      action: "RECORDING_DELETED",
      entityType: "Recording",
      entityId: String(recording._id),
      previousValue: { title: recording.title, originalFilename: recording.originalFilename },
    });

    res.status(200).json({
      success: true,
      message: "Recording deleted successfully.",
    });
  } catch (error) {
    console.error("[recordings:delete]", error instanceof Error ? error.message : error);
    res.status(500).json({
      success: false,
      message: "Failed to delete recording cleanly.",
    });
  }
}
