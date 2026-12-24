import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  FileText,
  GitBranch,
  ListTree,
  RotateCcw,
  Trash2,
  Users,
  Volume2,
} from "lucide-react";
import { ConfirmDeleteModal } from "../components/ConfirmDeleteModal";
import { DiarizationPanel } from "../components/DiarizationPanel";
import { ExtractionPanel } from "../components/ExtractionPanel";
import { ProcessingStatusBadge } from "../components/ProcessingStatusBadge";
import { StatusBadge } from "../components/StatusBadge";
import { TransactionsPanel } from "../components/TransactionsPanel";
import { useLanguage } from "../context/LanguageContext";
import {
  getRecordingDiarization,
  startRecordingDiarization,
  updateSpeakerRole,
} from "../services/diarizationService";
import {
  correctOperationalEvent,
  getRecordingExtraction,
  listRecordingEvents,
  startRecordingExtraction,
} from "../services/extractionService";
import {
  deleteRecording,
  getRecordingAudioUrl,
  getRecordingById,
  prepareRecordingAudio,
} from "../services/recordingService";
import {
  getRecordingTransactions,
  reconstructRecordingTransactions,
  updateTransaction,
} from "../services/transactionService";
import {
  getRecordingTranscription,
  startRecordingTranscription,
} from "../services/transcriptionService";
import type { DiarizationEnvelope, SpeakerRole } from "../types/diarization";
import type {
  CorrectEventPayload,
  ExtractionEnvelope,
  OperationalEventRecord,
} from "../types/extraction";
import type { Recording } from "../types/recording";
import type {
  RecordingTransactionsEnvelope,
  UpdateTransactionPayload,
} from "../types/transaction";
import type { TranscriptionEnvelope } from "../types/transcription";
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatFileSize,
} from "../utils/format";

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

export function RecordingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const audioRef = useRef<HTMLAudioElement>(null);

  const [recording, setRecording] = useState<Recording | null>(null);
  const [transcriptionData, setTranscriptionData] =
    useState<TranscriptionEnvelope | null>(null);
  const [diarizationData, setDiarizationData] =
    useState<DiarizationEnvelope | null>(null);
  const [extractionData, setExtractionData] =
    useState<ExtractionEnvelope | null>(null);
  const [events, setEvents] = useState<OperationalEventRecord[]>([]);
  const [txData, setTxData] = useState<RecordingTransactionsEnvelope | null>(null);
  const [activeRange, setActiveRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [prepareMessage, setPrepareMessage] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeMessage, setTranscribeMessage] = useState<string | null>(null);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [diarizing, setDiarizing] = useState(false);
  const [diarizeMessage, setDiarizeMessage] = useState<string | null>(null);
  const [diarizeError, setDiarizeError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [reconstructing, setReconstructing] = useState(false);
  const [txMessage, setTxMessage] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadRecording = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [rec, trans, diar, ext, evList, txEnv] = await Promise.all([
        getRecordingById(id),
        getRecordingTranscription(id).catch(() => null),
        getRecordingDiarization(id).catch(() => null),
        getRecordingExtraction(id).catch(() => null),
        listRecordingEvents(id).catch(() => []),
        getRecordingTransactions(id).catch(() => null),
      ]);
      setRecording(rec);
      if (trans) setTranscriptionData(trans);
      if (diar) setDiarizationData(diar);
      if (ext) setExtractionData(ext);
      setEvents(evList);
      if (txEnv) setTxData(txEnv);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || "Failed to load recording details.");
      } else {
        setError("Failed to load recording details.");
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadRecording();
  }, [loadRecording]);

  const handlePrepareAudio = async () => {
    if (!recording || preparing) return;
    setPreparing(true);
    setError(null);
    setPrepareMessage(null);
    try {
      const updated = await prepareRecordingAudio(recording._id);
      setRecording(updated);
      setPrepareMessage(
        "Audio prepared successfully as 16 kHz mono 16-bit PCM WAV. Original file preserved unchanged."
      );
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as
          | { message?: string; data?: Recording }
          | undefined;
        if (data?.data) setRecording(data.data);
        setError(data?.message || "Audio preparation failed.");
      } else {
        setError(err instanceof Error ? err.message : "Audio preparation failed.");
      }
    } finally {
      setPreparing(false);
    }
  };

  const handleTranscribe = async (forceRetry = false) => {
    if (!recording || transcribing || !recording.preparedAudioStorageKey) return;
    setTranscribing(true);
    setTranscribeError(null);
    setTranscribeMessage(null);
    try {
      const result = await startRecordingTranscription(recording._id, {
        forceRetry,
        language: lang,
      });
      setTranscribeMessage(result.message);
      const updatedEnvelope = await getRecordingTranscription(recording._id);
      setTranscriptionData(updatedEnvelope);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setTranscribeError(data?.message || "Transcription failed.");
      } else {
        setTranscribeError(
          err instanceof Error ? err.message : "Transcription failed."
        );
      }
      const updatedEnvelope = await getRecordingTranscription(recording._id).catch(
        () => null
      );
      if (updatedEnvelope) setTranscriptionData(updatedEnvelope);
    } finally {
      setTranscribing(false);
    }
  };

  const handleSeek = (seconds: number, endSeconds?: number) => {
    const audio = audioRef.current;
    if (endSeconds !== undefined) {
      setActiveRange({ start: seconds, end: endSeconds });
    }
    if (!audio) return;
    audio.currentTime = Math.max(0, seconds);
    void audio.play().catch(() => {});
  };

  const handleDiarize = async () => {
    if (!recording || diarizing || !recording.preparedAudioStorageKey) return;
    setDiarizing(true);
    setDiarizeError(null);
    setDiarizeMessage(null);
    try {
      const result = await startRecordingDiarization(recording._id);
      setDiarizeMessage(result.message);
      const updated = await getRecordingDiarization(recording._id);
      setDiarizationData(updated);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setDiarizeError(data?.message || "Speaker diarization failed.");
      } else {
        setDiarizeError(
          err instanceof Error ? err.message : "Speaker diarization failed."
        );
      }
      const updated = await getRecordingDiarization(recording._id).catch(
        () => null
      );
      if (updated) setDiarizationData(updated);
    } finally {
      setDiarizing(false);
    }
  };

  const handleUpdateSpeakerRole = async (
    speakerId: string,
    role: SpeakerRole
  ) => {
    if (!recording) return;
    setDiarizeError(null);
    try {
      await updateSpeakerRole(recording._id, speakerId, role);
      const updated = await getRecordingDiarization(recording._id);
      setDiarizationData(updated);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setDiarizeError(data?.message || "Failed to update speaker role.");
      } else {
        setDiarizeError("Failed to update speaker role.");
      }
    }
  };

  const handleExtract = async () => {
    if (!recording || extracting || !transcriptionData?.latestCompleted) return;
    setExtracting(true);
    setExtractError(null);
    setExtractMessage(null);
    try {
      const result = await startRecordingExtraction(recording._id);
      setExtractMessage(result.message);
      const [updatedExt, updatedEvents] = await Promise.all([
        getRecordingExtraction(recording._id),
        listRecordingEvents(recording._id),
      ]);
      setExtractionData(updatedExt);
      setEvents(updatedEvents);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setExtractError(data?.message || "Operational event extraction failed.");
      } else {
        setExtractError(
          err instanceof Error
            ? err.message
            : "Operational event extraction failed."
        );
      }
      const updatedExt = await getRecordingExtraction(recording._id).catch(
        () => null
      );
      if (updatedExt) setExtractionData(updatedExt);
    } finally {
      setExtracting(false);
    }
  };

  const handleCorrectEvent = async (
    eventId: string,
    payload: CorrectEventPayload
  ) => {
    if (!recording) return;
    setExtractError(null);
    try {
      await correctOperationalEvent(eventId, payload);
      const updatedEvents = await listRecordingEvents(recording._id);
      setEvents(updatedEvents);
      setExtractMessage("Event correction saved with full audit history.");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setExtractError(data?.message || "Failed to save event correction.");
      } else {
        setExtractError("Failed to save event correction.");
      }
    }
  };

  const handleReconstructTransactions = async () => {
    if (!recording || reconstructing || events.length === 0) return;
    setReconstructing(true);
    setTxError(null);
    setTxMessage(null);
    try {
      const result = await reconstructRecordingTransactions(recording._id);
      setTxMessage(result.message);
      const updated = await getRecordingTransactions(recording._id);
      setTxData(updated);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setTxError(data?.message || "Transaction reconstruction failed.");
      } else {
        setTxError("Transaction reconstruction failed.");
      }
    } finally {
      setReconstructing(false);
    }
  };

  const handleUpdateTransaction = async (
    txId: string,
    payload: UpdateTransactionPayload
  ) => {
    if (!recording) return;
    setTxError(null);
    try {
      await updateTransaction(txId, payload);
      const updated = await getRecordingTransactions(recording._id);
      setTxData(updated);
      setTxMessage("Transaction updated with audit history.");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setTxError(data?.message || "Failed to update transaction.");
      } else {
        setTxError("Failed to update transaction.");
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!recording) return;
    setDeleting(true);
    try {
      await deleteRecording(recording._id);
      navigate("/recordings");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || "Failed to delete recording.");
      } else {
        setError("Failed to delete recording.");
      }
      setDeleteOpen(false);
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading recording details...
      </div>
    );
  }

  if (!recording) {
    return (
      <div className="space-y-4">
        <Link
          to="/recordings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Recordings
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error || "Recording not found."}
        </div>
      </div>
    );
  }

  const isPrepared = Boolean(recording.preparedAudioStorageKey);
  const latestTranscript = transcriptionData?.latest ?? null;
  const completedTranscript = transcriptionData?.latestCompleted ?? null;
  const transcriptionStatus = transcribing
    ? "PROCESSING"
    : transcriptionData?.status ?? recording.transcriptionStatus ?? "NOT_STARTED";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <Link
            to="/recordings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("rd.back")}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold text-slate-900">
              {recording.title}
            </h2>
            <ProcessingStatusBadge status={recording.processingStatus} />
          </div>
          <p className="text-sm text-slate-500">{recording.originalFilename}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePrepareAudio()}
            disabled={preparing || transcribing}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Cpu className="h-4 w-4" />
            {preparing ? t("rd.preparing") : t("rd.prepare")}
          </button>
          <button
            type="button"
            onClick={() => void handleTranscribe(transcriptionStatus === "COMPLETED")}
            disabled={!isPrepared || transcribing || preparing || diarizing}
            title={
              !isPrepared
                ? "Prepare audio before running transcription"
                : "Run Speech-to-Text transcription"
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileText className="h-4 w-4" />
            {transcribing ? t("rd.transcribing") : t("rd.transcribe")}
          </button>
          <button
            type="button"
            onClick={() => void handleDiarize()}
            disabled={!isPrepared || diarizing || preparing || transcribing}
            title={
              !isPrepared
                ? "Prepare audio before identifying speakers"
                : "Run Speaker Diarization"
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Users className="h-4 w-4" />
            {diarizing ? t("rd.identifying") : t("rd.identify")}
          </button>
          <button
            type="button"
            onClick={() => void handleExtract()}
            disabled={!completedTranscript || extracting}
            title={
              !completedTranscript
                ? "Transcribe audio before extracting operational events"
                : "Extract Operational Events"
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ListTree className="h-4 w-4" />
            {extracting ? t("rd.extracting") : t("rd.extract")}
          </button>
          <button
            type="button"
            onClick={() => void handleReconstructTransactions()}
            disabled={events.length === 0 || reconstructing}
            title={
              events.length === 0
                ? "Extract operational events before reconstructing transactions"
                : "Reconstruct Transactions"
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <GitBranch className="h-4 w-4" />
            {reconstructing ? t("rd.reconstructing") : t("rd.reconstruct")}
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" />
            {t("rd.delete")}
          </button>
        </div>
      </div>

      {prepareMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{prepareMessage}</span>
        </div>
      )}

      {(error || recording.processingError) && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || recording.processingError}
        </div>
      )}

      {/* Audio Player */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Volume2 className="h-4 w-4 text-slate-600" />
          <span>{t("rd.audioTitle")}</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {t("rd.audioSub")}
        </p>
        <audio
          ref={audioRef}
          controls
          preload="metadata"
          className="mt-4 w-full"
          src={getRecordingAudioUrl(recording._id)}
        >
          Your browser does not support audio playback.
        </audio>
      </section>

      {/* Speech-to-Text Transcript */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              {t("rd.transcriptTitle")}
            </h3>
            {transcriptionStatus === "COMPLETED" && (
              <StatusBadge variant="compliant" label={t("rd.completed")} />
            )}
            {transcriptionStatus === "PROCESSING" && (
              <StatusBadge variant="loading" label={t("rd.transcribing")} />
            )}
            {transcriptionStatus === "FAILED" && (
              <StatusBadge variant="deviation" label={t("rd.failed")} />
            )}
            {transcriptionStatus === "NOT_STARTED" && (
              <StatusBadge variant="review" label="Not Started" />
            )}
          </div>

          {(transcriptionStatus === "FAILED" ||
            transcriptionStatus === "COMPLETED") &&
            isPrepared && (
              <button
                type="button"
                onClick={() => void handleTranscribe(true)}
                disabled={transcribing}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {transcriptionStatus === "FAILED"
                  ? "Retry Transcription"
                  : "Re-run Transcription"}
              </button>
            )}
        </div>

        {transcribeMessage && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{transcribeMessage}</span>
          </div>
        )}

        {(transcribeError ||
          (latestTranscript?.status === "FAILED" &&
            latestTranscript.errorMessage)) && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {transcribeError || latestTranscript?.errorMessage}
          </div>
        )}

        {!isPrepared ? (
          <p className="text-sm text-slate-500">
            Run <strong>Prepare Audio</strong> first to create a 16 kHz mono WAV
            working copy before transcribing.
          </p>
        ) : transcribing ? (
          <p className="text-sm text-slate-500">
            Running Whisper speech-to-text transcription on the prepared audio.
            The first run may take longer while the model downloads and loads.
          </p>
        ) : completedTranscript ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
              <span>
                <strong className="text-slate-800">Detected Language:</strong>{" "}
                {completedTranscript.language || "Unknown"}
                {completedTranscript.languageProbability != null
                  ? ` (${Math.round(completedTranscript.languageProbability * 100)}%)`
                  : ""}
              </span>
              <span>
                <strong className="text-slate-800">Model:</strong>{" "}
                {completedTranscript.modelConfiguration.engine} ·{" "}
                {completedTranscript.modelName} (
                {completedTranscript.modelConfiguration.device}/
                {completedTranscript.modelConfiguration.computeType})
              </span>
              <span>
                <strong className="text-slate-800">Attempt:</strong> #
                {completedTranscript.attemptNumber}
              </span>
              <span>
                <strong className="text-slate-800">Completed:</strong>{" "}
                {formatDateTime(completedTranscript.updatedAt)}
              </span>
            </div>

            <div>
              <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Full Transcript
              </h4>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {completedTranscript.fullText ||
                  "No speech detected in the prepared audio."}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Timestamped Segments ({completedTranscript.segments.length})
                </h4>
                <span className="text-[11px] text-slate-500">
                  Click a segment to seek the audio player
                </span>
              </div>

              {completedTranscript.segments.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No timestamped speech segments were returned.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {completedTranscript.segments.map((seg, idx) => (
                    <li key={`${seg.start}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => handleSeek(seg.start)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                      >
                        <span className="shrink-0 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                          {formatTimestamp(seg.start)} – {formatTimestamp(seg.end)}
                        </span>
                        <span className="flex-1 text-sm text-slate-800">
                          {seg.text}
                        </span>
                        {seg.confidence != null && (
                          <span className="shrink-0 text-xs text-slate-500">
                            {Math.round(seg.confidence * 100)}%
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No transcript generated yet. Click <strong>Transcribe Audio</strong>{" "}
            to run speech-to-text on the prepared WAV file.
          </p>
        )}
      </section>

      <DiarizationPanel
        isPrepared={isPrepared}
        diarizing={diarizing}
        diarizationData={diarizationData}
        diarizeMessage={diarizeMessage}
        diarizeError={diarizeError}
        activeRange={activeRange}
        onSeek={(start, end) => handleSeek(start, end)}
        onUpdateRole={handleUpdateSpeakerRole}
      />

      <ExtractionPanel
        hasTranscription={Boolean(completedTranscript)}
        extracting={extracting}
        extractionData={extractionData}
        events={events}
        extractMessage={extractMessage}
        extractError={extractError}
        onSeek={(start, end) => handleSeek(start, end)}
        onCorrectEvent={handleCorrectEvent}
      />

      <TransactionsPanel
        hasEvents={events.length > 0}
        reconstructing={reconstructing}
        data={txData}
        message={txMessage}
        error={txError}
        onSeek={(start, end) => handleSeek(start, end)}
        onUpdateTransaction={handleUpdateTransaction}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recording Metadata */}
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Recording Metadata
            </h3>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              Source: User-entered
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Recording Date</dt>
              <dd className="font-medium text-slate-900">
                {formatDate(recording.recordingDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">LC Gate Number</dt>
              <dd className="font-medium text-slate-900">
                {recording.gateNumber ? (
                  recording.gateNumber
                ) : recording.extractedGateNumbers &&
                  recording.extractedGateNumbers.length > 0 ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span>{recording.extractedGateNumbers.join(", ")}</span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                      extracted
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-500">Pending extraction</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Station Name</dt>
              <dd className="font-medium text-slate-900">
                {recording.stationName || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Station Code</dt>
              <dd className="font-medium text-slate-900">
                {recording.stationCode || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Railway Zone</dt>
              <dd className="font-medium text-slate-900">
                {recording.railwayZone || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Division</dt>
              <dd className="font-medium text-slate-900">
                {recording.railwayDivision || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Source / Logger ID</dt>
              <dd className="font-medium text-slate-900">
                {recording.sourceIdentifier || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Time Window</dt>
              <dd className="font-medium text-slate-900">
                {recording.recordingStartTime || recording.recordingEndTime
                  ? `${recording.recordingStartTime || "?"} – ${recording.recordingEndTime || "?"}`
                  : "—"}
              </dd>
            </div>
            {recording.description && (
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Remarks</dt>
                <dd className="text-slate-700">{recording.description}</dd>
              </div>
            )}
          </dl>
        </section>

        {/* File & Prepared Audio Info */}
        <section className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Original File Properties
            </h3>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Format</dt>
                <dd className="font-medium uppercase text-slate-900">
                  {recording.fileExtension.replace(".", "")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">File Size</dt>
                <dd className="font-medium text-slate-900">
                  {formatFileSize(recording.fileSize)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Duration</dt>
                <dd className="font-medium text-slate-900">
                  {formatDuration(recording.durationSeconds)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Uploaded At</dt>
                <dd className="font-medium text-slate-900">
                  {formatDateTime(recording.createdAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Prepared Audio Artifact
            </h3>
            {recording.preparedAudioStorageKey ? (
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Format</dt>
                  <dd className="font-medium uppercase text-slate-900">
                    {recording.preparedAudioFormat || "WAV"} (PCM 16-bit)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Sample Rate</dt>
                  <dd className="font-medium text-slate-900">
                    {recording.preparedAudioSampleRate
                      ? `${recording.preparedAudioSampleRate} Hz`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Channels</dt>
                  <dd className="font-medium text-slate-900">
                    {recording.preparedAudioChannels === 1
                      ? "Mono (1)"
                      : recording.preparedAudioChannels ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Duration</dt>
                  <dd className="font-medium text-slate-900">
                    {formatDuration(recording.preparedAudioDurationSeconds)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Artifact Size</dt>
                  <dd className="font-medium text-slate-900">
                    {formatFileSize(recording.preparedAudioSize)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Prepared At</dt>
                  <dd className="font-medium text-slate-900">
                    {formatDateTime(recording.lastPreparedAt)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Not yet prepared. Click <strong>Prepare Audio</strong> to create
                a separate 16 kHz mono WAV working copy via the Python AI
                service.
              </p>
            )}
          </div>
        </section>
      </div>

      <ConfirmDeleteModal
        open={deleteOpen}
        title="Delete Recording"
        description={`Are you sure you want to delete "${recording.title}"? This will remove the original audio, any prepared WAV artifact, and its transcription history.`}
        deleting={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
