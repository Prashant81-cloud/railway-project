import { Router } from "express";
import {
  createRecording,
  deleteRecording,
  getRecordingById,
  listRecordings,
  prepareRecordingAudio,
  streamRecordingAudio,
} from "../controllers/recordingController";
import {
  getDiarization,
  startDiarization,
  updateSpeakerRole,
} from "../controllers/diarizationController";
import {
  getExtraction,
  listRecordingEvents,
  startExtraction,
} from "../controllers/extractionController";
import {
  getRecordingTransactions,
  getUnassignedEvents,
  reconstructTransactions,
} from "../controllers/transactionController";
import { classifyRecordingTransactions } from "../controllers/scenarioController";
import { evaluateRecordingCompliance } from "../controllers/complianceController";
import {
  authenticate,
  authenticateAudio,
  authorize,
} from "../middlewares/authMiddleware";
import { uploadAudioMiddleware } from "../middlewares/uploadMiddleware";

export const recordingRouter = Router();

recordingRouter.post(
  "/",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  uploadAudioMiddleware,
  createRecording
);
recordingRouter.get("/", authenticate, listRecordings);
recordingRouter.get("/:id", authenticate, getRecordingById);
recordingRouter.get("/:id/audio", authenticateAudio, streamRecordingAudio);
recordingRouter.post(
  "/:id/prepare",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  prepareRecordingAudio
);
recordingRouter.post(
  "/:id/transcribe",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  (req, res, next) => {
    void import("../controllers/transcriptionController").then((m) =>
      m.startTranscription(req, res).catch(next)
    );
  }
);
recordingRouter.get("/:id/transcription", authenticate, (req, res, next) => {
  void import("../controllers/transcriptionController").then((m) =>
    m.getTranscription(req, res).catch(next)
  );
});
recordingRouter.post(
  "/:id/diarize",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  startDiarization
);
recordingRouter.get("/:id/diarization", authenticate, getDiarization);
recordingRouter.patch(
  "/:id/speakers/:speakerId/role",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  updateSpeakerRole
);
recordingRouter.post(
  "/:id/extract",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  startExtraction
);
recordingRouter.get("/:id/extraction", authenticate, getExtraction);
recordingRouter.get("/:id/events", authenticate, listRecordingEvents);
recordingRouter.post(
  "/:id/reconstruct-transactions",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  reconstructTransactions
);
recordingRouter.get("/:id/transactions", authenticate, getRecordingTransactions);
recordingRouter.get("/:id/unassigned-events", authenticate, getUnassignedEvents);
recordingRouter.post(
  "/:id/classify-transactions",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  classifyRecordingTransactions
);
recordingRouter.post(
  "/:id/evaluate-compliance",
  authenticate,
  authorize("ADMIN", "REVIEWER"),
  evaluateRecordingCompliance
);
recordingRouter.delete("/:id", authenticate, authorize("ADMIN"), deleteRecording);
