import mongoose from "mongoose";
import type { Request, Response } from "express";
import { getDatabaseStatus } from "../config/db";
import { Recording } from "../models/Recording";
import { Transcription } from "../models/Transcription";
import { transcribeAudioWithAiService } from "../services/aiServiceClient";
import { storageService } from "../services/storageService";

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

export async function startTranscription(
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

  if (!recording.preparedAudioStorageKey) {
    res.status(400).json({
      success: false,
      message:
        "Audio preparation has not completed yet. Please run 'Prepare Audio' before transcription.",
    });
    return;
  }

  const preparedStat = await storageService.getFileStat(
    recording.preparedAudioStorageKey
  );
  if (!preparedStat) {
    res.status(400).json({
      success: false,
      message:
        "Prepared audio file is missing from storage. Please re-run 'Prepare Audio' first.",
    });
    return;
  }

  // Prevent accidental duplicate concurrent transcription
  const inProgress = await Transcription.findOne({
    recordingId: recording._id,
    status: "PROCESSING",
  });
  if (inProgress) {
    res.status(409).json({
      success: false,
      message: "Transcription is already in progress for this recording.",
      data: inProgress,
    });
    return;
  }

  const forceRetry = req.body?.forceRetry === true;
  const existingCompleted = await Transcription.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ createdAt: -1 });

  if (existingCompleted && !forceRetry) {
    res.status(200).json({
      success: true,
      alreadyTranscribed: true,
      message: "Recording already has a completed transcription.",
      data: existingCompleted,
    });
    return;
  }

  const latestAttempt = await Transcription.findOne({
    recordingId: recording._id,
  }).sort({ attemptNumber: -1 });
  const nextAttempt = (latestAttempt?.attemptNumber ?? 0) + 1;

  const attempt = await Transcription.create({
    recordingId: recording._id,
    fullText: "",
    segments: [],
    modelName: process.env.ASR_MODEL || "small",
    modelConfiguration: {
      engine: "faster-whisper",
      model: process.env.ASR_MODEL || "small",
      device: process.env.ASR_DEVICE || "cpu",
      computeType: process.env.ASR_COMPUTE_TYPE || "int8",
      task: "transcribe",
      vadFilter: true,
    },
    status: "PROCESSING",
    errorMessage: null,
    attemptNumber: nextAttempt,
  });

  recording.transcriptionStatus = "PROCESSING";
  await recording.save();

  try {
    const preparedPath = storageService.resolveSafePath(
      recording.preparedAudioStorageKey
    );
    const requestedLang =
      req.body?.language === "hi" || req.body?.language === "en"
        ? (req.body.language as "en" | "hi")
        : undefined;
    const result = await transcribeAudioWithAiService(
      preparedPath,
      "prepared.wav",
      requestedLang
    );

    attempt.language = result.language;
    attempt.languageProbability = result.language_probability;
    attempt.durationSeconds = result.duration_seconds;
    attempt.fullText = result.full_text;
    attempt.segments = result.segments.map((seg) => ({
      start: seg.start,
      end: seg.end,
      text: seg.text,
      confidence: seg.confidence,
    }));
    attempt.modelName = result.model;
    attempt.modelConfiguration = {
      engine: result.model_configuration.engine,
      model: result.model_configuration.model,
      device: result.model_configuration.device,
      computeType: result.model_configuration.compute_type,
      task: result.model_configuration.task,
      vadFilter: result.model_configuration.vad_filter,
    };
    attempt.status = "COMPLETED";
    attempt.errorMessage = null;
    await attempt.save();

    recording.transcriptionStatus = "COMPLETED";
    if (!recording.durationSeconds && result.duration_seconds) {
      recording.durationSeconds = result.duration_seconds;
    }
    await recording.save();

    res.status(200).json({
      success: true,
      message: "Transcription completed successfully.",
      data: attempt,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Transcription failed.";

    attempt.status = "FAILED";
    attempt.errorMessage = message;
    await attempt.save();

    recording.transcriptionStatus = existingCompleted ? "COMPLETED" : "FAILED";
    await recording.save();

    res.status(502).json({
      success: false,
      message,
      data: attempt,
    });
  }
}

export async function getTranscription(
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

  const recording = await Recording.findById(id).select("_id transcriptionStatus");
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  const [latest, latestCompleted, historyCount] = await Promise.all([
    Transcription.findOne({ recordingId: recording._id }).sort({ createdAt: -1 }),
    Transcription.findOne({
      recordingId: recording._id,
      status: "COMPLETED",
    }).sort({ createdAt: -1 }),
    Transcription.countDocuments({ recordingId: recording._id }),
  ]);

  if (!latest) {
    res.status(200).json({
      success: true,
      data: {
        status: "NOT_STARTED",
        latest: null,
        latestCompleted: null,
        historyCount: 0,
      },
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: {
      status: latest.status,
      latest,
      latestCompleted,
      historyCount,
    },
  });
}
