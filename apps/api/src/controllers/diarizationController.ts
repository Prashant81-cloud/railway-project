import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { Diarization } from "../models/Diarization";
import { Recording } from "../models/Recording";
import { Speaker, SPEAKER_ROLES } from "../models/Speaker";
import { Transcription } from "../models/Transcription";
import {
  diarizeAudioWithAiService,
  identifyRolesWithAiService,
} from "../services/aiServiceClient";
import { storageService } from "../services/storageService";
import { alignTranscriptWithDiarization } from "../utils/speakerAlignment";

const updateRoleSchema = z.object({
  role: z.enum(SPEAKER_ROLES),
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

export async function startDiarization(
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
        "Audio preparation has not completed yet. Please run 'Prepare Audio' before speaker diarization.",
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

  const inProgress = await Diarization.findOne({
    recordingId: recording._id,
    status: "PROCESSING",
  });
  if (inProgress) {
    res.status(409).json({
      success: false,
      message: "Speaker diarization is already in progress for this recording.",
      data: inProgress,
    });
    return;
  }

  const existingCompleted = await Diarization.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ createdAt: -1 });

  const latestTranscription = await Transcription.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ createdAt: -1 });

  const latestAttempt = await Diarization.findOne({
    recordingId: recording._id,
  }).sort({ attemptNumber: -1 });
  const nextAttempt = (latestAttempt?.attemptNumber ?? 0) + 1;

  const attempt = await Diarization.create({
    recordingId: recording._id,
    transcriptionId: latestTranscription?._id ?? null,
    speakers: [],
    segments: [],
    alignedTranscript: [],
    modelName:
      process.env.DIARIZATION_MODEL || "pyannote/speaker-diarization-community-1",
    modelConfiguration: {
      engine: "pyannote.audio",
      model:
        process.env.DIARIZATION_MODEL ||
        "pyannote/speaker-diarization-community-1",
      device: process.env.DIARIZATION_DEVICE || "cpu",
    },
    status: "PROCESSING",
    errorMessage: null,
    attemptNumber: nextAttempt,
  });

  recording.diarizationStatus = "PROCESSING";
  await recording.save();

  try {
    const preparedPath = storageService.resolveSafePath(
      recording.preparedAudioStorageKey
    );
    const result = await diarizeAudioWithAiService(preparedPath, "prepared.wav");

    const normalizedSegments = result.segments.map((seg) => ({
      speakerId: seg.speaker_id,
      start: seg.start,
      end: seg.end,
      confidence: seg.confidence,
      overlapsWith: seg.overlaps_with ?? [],
    }));

    const alignedTranscript = latestTranscription
      ? alignTranscriptWithDiarization(
          latestTranscription.segments,
          normalizedSegments
        )
      : [];

    // Evidence-based role identification using aligned Phase 3 transcript text.
    // Falls back safely to raw diarization speakers (UNKNOWN) if no transcript exists.
    let resolvedSpeakers = result.speakers;
    if (alignedTranscript.length > 0 && result.speakers.length > 0) {
      const speakerTexts: Record<string, string[]> = {};
      for (const seg of alignedTranscript) {
        if (seg.assignmentStatus === "MATCHED" && seg.speakerId && seg.text) {
          if (!speakerTexts[seg.speakerId]) speakerTexts[seg.speakerId] = [];
          speakerTexts[seg.speakerId].push(seg.text);
        }
      }

      if (Object.keys(speakerTexts).length > 0) {
        try {
          const roleResult = await identifyRolesWithAiService(
            result.speakers.map((sp) => sp.speaker_id),
            speakerTexts
          );
          if (roleResult.success && roleResult.speakers.length > 0) {
            resolvedSpeakers = roleResult.speakers;
          }
        } catch {
          // Keep UNKNOWN speakers from diarization if role service call fails
        }
      }
    }

    attempt.speakers = resolvedSpeakers.map((sp) => ({
      speakerId: sp.speaker_id,
      role: sp.role,
      roleConfidence: sp.role_confidence,
      roleAssignmentMethod: sp.role_assignment_method,
      roleEvidence: sp.role_evidence,
    }));
    attempt.segments = normalizedSegments;
    attempt.alignedTranscript = alignedTranscript;
    attempt.modelName = result.model;
    attempt.modelConfiguration = {
      engine: result.model_configuration.engine,
      model: result.model_configuration.model,
      device: result.model_configuration.device,
    };
    attempt.status = "COMPLETED";
    attempt.errorMessage = null;
    await attempt.save();

    // Upsert speaker documents while preserving any prior human corrections
    for (const sp of resolvedSpeakers) {
      const existing = await Speaker.findOne({
        recordingId: recording._id,
        speakerId: sp.speaker_id,
      });

      if (existing) {
        existing.aiAssignedRole = sp.role;
        existing.aiRoleConfidence = sp.role_confidence;
        existing.aiRoleMethod = sp.role_assignment_method;
        existing.aiRoleEvidence = sp.role_evidence;
        existing.assignedRole = existing.humanRole ?? sp.role;
        await existing.save();
      } else {
        await Speaker.create({
          recordingId: recording._id,
          speakerId: sp.speaker_id,
          aiAssignedRole: sp.role,
          aiRoleConfidence: sp.role_confidence,
          aiRoleMethod: sp.role_assignment_method,
          aiRoleEvidence: sp.role_evidence,
          assignedRole: sp.role,
        });
      }
    }

    recording.diarizationStatus = "COMPLETED";
    await recording.save();

    const speakers = await Speaker.find({ recordingId: recording._id }).sort({
      speakerId: 1,
    });

    res.status(200).json({
      success: true,
      message: "Speaker diarization completed successfully.",
      data: {
        diarization: attempt,
        speakers,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Speaker diarization failed.";

    attempt.status = "FAILED";
    attempt.errorMessage = message;
    await attempt.save();

    recording.diarizationStatus = existingCompleted ? "COMPLETED" : "FAILED";
    await recording.save();

    res.status(502).json({
      success: false,
      message,
      data: attempt,
    });
  }
}

export async function getDiarization(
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

  const recording = await Recording.findById(id).select("_id diarizationStatus");
  if (!recording) {
    res.status(404).json({
      success: false,
      message: "Recording not found.",
    });
    return;
  }

  const [latest, latestCompleted, speakers, historyCount] = await Promise.all([
    Diarization.findOne({ recordingId: recording._id }).sort({ createdAt: -1 }),
    Diarization.findOne({
      recordingId: recording._id,
      status: "COMPLETED",
    }).sort({ createdAt: -1 }),
    Speaker.find({ recordingId: recording._id }).sort({ speakerId: 1 }),
    Diarization.countDocuments({ recordingId: recording._id }),
  ]);

  if (!latest) {
    res.status(200).json({
      success: true,
      data: {
        status: "NOT_STARTED",
        latest: null,
        latestCompleted: null,
        speakers: [],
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
      speakers,
      historyCount,
    },
  });
}

/**
 * Updates the human-verified role for a speaker without overwriting
 * the original AI-assigned role fields.
 * NOTE: Authentication/RBAC middleware should be added before production.
 */
export async function updateSpeakerRole(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id, speakerId } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid recording ID format.",
    });
    return;
  }

  const parsed = updateRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid role assignment payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const speaker = await Speaker.findOne({
    recordingId: id,
    speakerId,
  });
  if (!speaker) {
    res.status(404).json({
      success: false,
      message: `Speaker '${speakerId}' not found for this recording.`,
    });
    return;
  }

  speaker.humanRole = parsed.data.role;
  speaker.humanRoleNote = parsed.data.note ?? null;
  speaker.humanRoleUpdatedAt = new Date();
  speaker.assignedRole = parsed.data.role;
  await speaker.save();

  res.status(200).json({
    success: true,
    message: `Speaker '${speakerId}' role updated to ${parsed.data.role}.`,
    data: speaker,
  });
}
