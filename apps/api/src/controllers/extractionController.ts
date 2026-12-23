import mongoose from "mongoose";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { Diarization } from "../models/Diarization";
import { ExtractionRun } from "../models/ExtractionRun";
import {
  EVENT_CATEGORIES,
  EXTRACTION_STATUSES,
  OperationalEvent,
  type EventCategory,
  type IEventEntities,
  type IHumanCorrectionEntry,
} from "../models/OperationalEvent";
import { Recording } from "../models/Recording";
import { Speaker } from "../models/Speaker";
import { Transcription } from "../models/Transcription";
import { extractEventsWithAiService } from "../services/aiServiceClient";

const correctEventSchema = z.object({
  eventType: z.enum(EVENT_CATEGORIES).optional(),
  trainNumber: z.string().trim().max(20).nullable().optional(),
  gateNumber: z.string().trim().max(20).nullable().optional(),
  direction: z.enum(["UP", "DN"]).nullable().optional(),
  masterPN: z.string().trim().max(20).nullable().optional(),
  gatePN: z.string().trim().max(20).nullable().optional(),
  extractionStatus: z.enum(EXTRACTION_STATUSES).optional(),
  reason: z.string().trim().max(500).optional(),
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

export async function startExtraction(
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

  const transcription = await Transcription.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ createdAt: -1 });

  if (!transcription) {
    res.status(400).json({
      success: false,
      message:
        "No completed transcription found for this recording. Please transcribe audio first.",
    });
    return;
  }

  const inProgress = await ExtractionRun.findOne({
    recordingId: recording._id,
    status: "PROCESSING",
  });
  if (inProgress) {
    res.status(409).json({
      success: false,
      message: "Event extraction is already in progress for this recording.",
    });
    return;
  }

  const existingCompleted = await ExtractionRun.findOne({
    recordingId: recording._id,
    status: "COMPLETED",
  }).sort({ attemptNumber: -1 });

  const latestRun = await ExtractionRun.findOne({
    recordingId: recording._id,
  }).sort({ attemptNumber: -1 });
  const nextAttempt = (latestRun?.attemptNumber ?? 0) + 1;

  // Use Phase 4 diarization if available; otherwise keep speaker attribution explicitly unavailable.
  const [diarization, speakers] = await Promise.all([
    Diarization.findOne({
      recordingId: recording._id,
      status: "COMPLETED",
    }).sort({ createdAt: -1 }),
    Speaker.find({ recordingId: recording._id }),
  ]);

  const speakerRoleMap = new Map(speakers.map((s) => [s.speakerId, s.assignedRole]));
  const hasDiarization = Boolean(diarization && diarization.alignedTranscript.length > 0);

  const inputSegments = transcription.segments.map((seg, index) => {
    const aligned = hasDiarization
      ? diarization!.alignedTranscript.find(
          (a) => a.start === seg.start && a.end === seg.end && a.text === seg.text
        )
      : undefined;

    const speakerId =
      aligned && aligned.assignmentStatus === "MATCHED" ? aligned.speakerId ?? null : null;
    const speakerRole = speakerId
      ? speakerRoleMap.get(speakerId) ?? "UNKNOWN"
      : "UNKNOWN";

    return {
      index,
      start: seg.start,
      end: seg.end,
      text: seg.text,
      speaker_id: speakerId,
      speaker_role: speakerRole,
    };
  });

  const run = await ExtractionRun.create({
    recordingId: recording._id,
    transcriptionId: transcription._id,
    attemptNumber: nextAttempt,
    status: "PROCESSING",
    speakerAttributionAvailable: hasDiarization,
    entities: [],
    eventCount: 0,
    modelName: "deterministic-multilingual-v1",
    extractionMethod: "rule-based-nlp",
  });

  recording.extractionStatus = "PROCESSING";
  await recording.save();

  try {
    const aiResult = await extractEventsWithAiService({
      recording_id: String(recording._id),
      language: transcription.language ?? null,
      speaker_attribution_available: hasDiarization,
      segments: inputSegments,
    });

    const eventDocs = aiResult.events.map((ev) => {
      const entities: IEventEntities = {
        trainNumber: ev.entities.train_number,
        gateNumber: ev.entities.gate_number,
        direction: ev.entities.direction,
        masterPN: ev.entities.master_pn,
        gatePN: ev.entities.gate_pn,
        stationName: ev.entities.station_name,
        stationCode: ev.entities.station_code,
      };
      return {
        recordingId: recording._id,
        transcriptionId: transcription._id,
        extractionAttempt: nextAttempt,
        eventType: ev.event_type as EventCategory,
        speakerId: ev.speaker_id,
        speakerRole: ev.speaker_role,
        speakerAttributionAvailable: ev.speaker_attribution_available,
        entities,
        timestamp: {
          start: ev.timestamp.start,
          end: ev.timestamp.end,
        },
        evidenceText: ev.evidence_text,
        evidenceSegmentIndices: ev.evidence_segment_indices,
        confidence: ev.confidence,
        extractionStatus: ev.extraction_status,
        extractionMethod: aiResult.extraction_method,
        modelName: aiResult.model_name,
        notes: ev.notes,
        originalAiSnapshot: {
          eventType: ev.event_type as EventCategory,
          entities,
          extractionStatus: ev.extraction_status,
        },
        humanCorrections: [],
        isHumanCorrected: false,
      };
    });

    const savedEvents =
      eventDocs.length > 0 ? await OperationalEvent.insertMany(eventDocs) : [];

    run.entities = aiResult.entities.map((f) => ({
      fieldType: f.field_type,
      value: f.value,
      confidence: f.confidence,
      extractionStatus: f.extraction_status,
      evidence: {
        text: f.evidence.text,
        start: f.evidence.start,
        end: f.evidence.end,
        segmentIndices: f.evidence.segment_indices,
      },
      speakerId: f.speaker_id,
      speakerRole: f.speaker_role,
    }));
    run.eventCount = savedEvents.length;
    run.modelName = aiResult.model_name;
    run.extractionMethod = aiResult.extraction_method;
    run.status = "COMPLETED";
    run.errorMessage = null;
    await run.save();

    // Save unique extracted gate numbers separately on Recording so the dashboard
    // can display them without overwriting any user-entered metadata.
    const uniqueExtractedGates = Array.from(
      new Set(
        savedEvents
          .map((ev) => ev.entities?.gateNumber?.trim())
          .filter((g): g is string => Boolean(g))
      )
    );
    recording.extractedGateNumbers = uniqueExtractedGates;
    recording.extractionStatus = "COMPLETED";
    await recording.save();

    res.status(200).json({
      success: true,
      message: `Extracted ${savedEvents.length} operational event(s).`,
      data: {
        run,
        events: savedEvents,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Operational event extraction failed.";

    run.status = "FAILED";
    run.errorMessage = message;
    await run.save();

    recording.extractionStatus = existingCompleted ? "COMPLETED" : "FAILED";
    await recording.save();

    res.status(502).json({
      success: false,
      message,
      data: run,
    });
  }
}

export async function getExtraction(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid recording ID format." });
    return;
  }

  const recording = await Recording.findById(id).select("_id extractionStatus");
  if (!recording) {
    res.status(404).json({ success: false, message: "Recording not found." });
    return;
  }

  const [latestRun, latestCompletedRun, historyCount] = await Promise.all([
    ExtractionRun.findOne({ recordingId: recording._id }).sort({ attemptNumber: -1 }),
    ExtractionRun.findOne({
      recordingId: recording._id,
      status: "COMPLETED",
    }).sort({ attemptNumber: -1 }),
    ExtractionRun.countDocuments({ recordingId: recording._id }),
  ]);

  if (!latestRun) {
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
      status: latestRun.status,
      latest: latestRun,
      latestCompleted: latestCompletedRun,
      historyCount,
    },
  });
}

export async function listRecordingEvents(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { id } = req.params;
  if (!isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid recording ID format." });
    return;
  }

  const latestCompletedRun = await ExtractionRun.findOne({
    recordingId: id,
    status: "COMPLETED",
  }).sort({ attemptNumber: -1 });

  if (!latestCompletedRun) {
    res.status(200).json({
      success: true,
      data: [],
    });
    return;
  }

  const events = await OperationalEvent.find({
    recordingId: id,
    extractionAttempt: latestCompletedRun.attemptNumber,
  }).sort({ "timestamp.start": 1 });

  res.status(200).json({
    success: true,
    data: events,
  });
}

export async function getEventById(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { eventId } = req.params;
  if (!isValidObjectId(eventId)) {
    res.status(400).json({ success: false, message: "Invalid event ID format." });
    return;
  }

  const event = await OperationalEvent.findById(eventId).populate(
    "recordingId",
    "title originalFilename recordingDate stationName stationCode gateNumber"
  );
  if (!event) {
    res.status(404).json({ success: false, message: "Operational event not found." });
    return;
  }

  res.status(200).json({
    success: true,
    data: event,
  });
}

/**
 * Human correction endpoint.
 * Preserves the original AI extraction snapshot and appends an audit entry.
 * NOTE: Authentication/RBAC middleware should be added before production.
 */
export async function correctEvent(
  req: Request,
  res: Response
): Promise<void> {
  if (!ensureDbConnected(res)) return;

  const { eventId } = req.params;
  if (!isValidObjectId(eventId)) {
    res.status(400).json({ success: false, message: "Invalid event ID format." });
    return;
  }

  const parsed = correctEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid correction payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const event = await OperationalEvent.findById(eventId);
  if (!event) {
    res.status(404).json({ success: false, message: "Operational event not found." });
    return;
  }

  const now = new Date();
  const reason = parsed.data.reason ?? null;
  const newEntries: IHumanCorrectionEntry[] = [];

  if (parsed.data.eventType && parsed.data.eventType !== event.eventType) {
    newEntries.push({
      field: "eventType",
      originalValue: event.eventType,
      correctedValue: parsed.data.eventType,
      reason,
      correctedAt: now,
    });
    event.eventType = parsed.data.eventType;
  }

  if (
    parsed.data.extractionStatus &&
    parsed.data.extractionStatus !== event.extractionStatus
  ) {
    newEntries.push({
      field: "extractionStatus",
      originalValue: event.extractionStatus,
      correctedValue: parsed.data.extractionStatus,
      reason,
      correctedAt: now,
    });
    event.extractionStatus = parsed.data.extractionStatus;
  }

  const entityFields: Array<
    "trainNumber" | "gateNumber" | "direction" | "masterPN" | "gatePN"
  > = ["trainNumber", "gateNumber", "direction", "masterPN", "gatePN"];

  for (const field of entityFields) {
    if (parsed.data[field] !== undefined) {
      const nextVal = parsed.data[field] === "" ? null : parsed.data[field] ?? null;
      const prevVal = event.entities[field] ?? null;
      if (nextVal !== prevVal) {
        newEntries.push({
          field: `entities.${field}`,
          originalValue: prevVal,
          correctedValue: nextVal,
          reason,
          correctedAt: now,
        });
        event.entities[field] = nextVal as never;
      }
    }
  }

  if (newEntries.length === 0) {
    res.status(200).json({
      success: true,
      message: "No changes applied.",
      data: event,
    });
    return;
  }

  event.humanCorrections.push(...newEntries);
  event.isHumanCorrected = true;
  await event.save();

  res.status(200).json({
    success: true,
    message: `Applied ${newEntries.length} audited correction(s).`,
    data: event,
  });
}
