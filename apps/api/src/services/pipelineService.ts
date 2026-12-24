import type { Request, Response } from "express";
import { Recording } from "../models/Recording";
import { evaluateRecordingCompliance } from "../controllers/complianceController";
import { startDiarization } from "../controllers/diarizationController";
import { startExtraction } from "../controllers/extractionController";
import { prepareRecordingAudio } from "../controllers/recordingController";
import { classifyRecordingTransactions } from "../controllers/scenarioController";
import { reconstructTransactions } from "../controllers/transactionController";
import { startTranscription } from "../controllers/transcriptionController";
import { syncReviewQueue } from "../controllers/reviewQueueController";
import { createNotification } from "./notificationService";

interface StepResult {
  statusCode: number;
  body: { success?: boolean; message?: string; [key: string]: unknown };
}

function makeInternalReq(
  recordingId: string,
  user?: Request["user"],
  language?: "en" | "hi"
): Request {
  return {
    params: { id: recordingId },
    query: {},
    body: language ? { language } : {},
    user,
    ip: "internal-pipeline",
    headers: {},
    get: () => undefined,
  } as unknown as Request;
}

async function runControllerStep(
  fn: (req: Request, res: Response) => Promise<void>,
  recordingId: string,
  user?: Request["user"],
  language?: "en" | "hi"
): Promise<StepResult> {
  return new Promise<StepResult>((resolve, reject) => {
    const result: StepResult = { statusCode: 200, body: {} };
    const mockRes = {
      status(code: number) {
        result.statusCode = code;
        return this;
      },
      json(payload: StepResult["body"]) {
        result.body = payload ?? {};
        resolve(result);
        return this;
      },
      send(payload: StepResult["body"]) {
        result.body = payload ?? {};
        resolve(result);
        return this;
      },
    } as unknown as Response;

    fn(makeInternalReq(recordingId, user, language), mockRes).catch(reject);
  });
}

const PIPELINE_STEPS: Array<{
  label: string;
  run: (req: Request, res: Response) => Promise<void>;
  required: boolean;
}> = [
  { label: "Audio preparation", run: prepareRecordingAudio, required: true },
  { label: "Transcription (ASR)", run: startTranscription, required: true },
  { label: "Speaker diarization & role ID", run: startDiarization, required: false },
  { label: "Operational event extraction", run: startExtraction, required: true },
  { label: "Transaction reconstruction", run: reconstructTransactions, required: true },
  { label: "Scenario classification", run: classifyRecordingTransactions, required: false },
  { label: "Compliance evaluation", run: evaluateRecordingCompliance, required: false },
  { label: "Review queue sync", run: syncReviewQueue, required: false },
];

/**
 * Runs the entire recording analysis pipeline in the background right after upload.
 * Updates recording.processingStatus to COMPLETED or FAILED (with processingError).
 */
export async function runFullPipelineInBackground(
  recordingId: string,
  user?: Request["user"],
  language?: "en" | "hi"
): Promise<void> {
  try {
    await Recording.findByIdAndUpdate(recordingId, {
      processingStatus: "PROCESSING",
      processingError: null,
    });

    for (const step of PIPELINE_STEPS) {
      try {
        const res = await runControllerStep(step.run, recordingId, user, language);
        const failed = res.statusCode >= 400 || res.body?.success === false;
        if (failed) {
          const msg = `${step.label} failed: ${res.body?.message || `HTTP ${res.statusCode}`}`;
          console.warn(`[pipeline] ${recordingId} — ${msg}`);
          if (step.required) {
            await Recording.findByIdAndUpdate(recordingId, {
              processingStatus: "FAILED",
              processingError: msg,
            });
            void createNotification({
              type: "PROCESSING_FAILED",
              title: "Recording processing failed",
              message: msg,
              entityType: "Recording",
              entityId: recordingId,
            });
            return;
          }
        }
      } catch (stepErr) {
        const msg = `${step.label} error: ${stepErr instanceof Error ? stepErr.message : String(stepErr)}`;
        console.error(`[pipeline] ${recordingId} — ${msg}`);
        if (step.required) {
          await Recording.findByIdAndUpdate(recordingId, {
            processingStatus: "FAILED",
            processingError: msg,
          });
          void createNotification({
            type: "PROCESSING_FAILED",
            title: "Recording processing failed",
            message: msg,
            entityType: "Recording",
            entityId: recordingId,
          });
          return;
        }
      }
    }

    await Recording.findByIdAndUpdate(recordingId, {
      processingStatus: "COMPLETED",
      processingError: null,
    });
    void createNotification({
      type: "PROCESSING_COMPLETED",
      title: "Recording analysis completed",
      message: "Full AI pipeline finished. Click to view transcript, events, transactions & compliance.",
      entityType: "Recording",
      entityId: recordingId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[pipeline] ${recordingId} unexpected error:`, msg);
    await Recording.findByIdAndUpdate(recordingId, {
      processingStatus: "FAILED",
      processingError: msg,
    }).catch(() => {});
  }
}
