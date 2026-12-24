import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import axios from "axios";
import { CheckCircle2, FileAudio, MapPin, Upload, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { uploadRecording } from "../services/recordingService";
import type { Recording, UploadRecordingMetadata } from "../types/recording";
import { formatFileSize } from "../utils/format";

const ALLOWED_EXTENSIONS = [".wav", ".mp3", ".m4a", ".flac", ".ogg"];
const MAX_SIZE_BYTES = 100 * 1024 * 1024;

function buildInitialMetadata(
  stationName?: string | null,
  stationCode?: string | null,
  railwayZone?: string | null,
  railwayDivision?: string | null
): UploadRecordingMetadata {
  return {
    title: "",
    recordingDate: new Date().toISOString().slice(0, 10),
    stationName: stationName ?? "",
    stationCode: stationCode ?? "",
    gateNumber: "",
    railwayZone: railwayZone ?? "",
    railwayDivision: railwayDivision ?? "",
    sourceIdentifier: "",
    description: "",
    recordingStartTime: "",
    recordingEndTime: "",
  };
}

interface UploadRecordingModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (recording: Recording) => void;
}

export function UploadRecordingModal({
  open,
  onClose,
  onUploaded,
}: UploadRecordingModalProps) {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [metadata, setMetadata] = useState<UploadRecordingMetadata>(() =>
    buildInitialMetadata(
      user?.stationName,
      user?.stationCode,
      user?.railwayZone,
      user?.railwayDivision
    )
  );
  const hasDefaultStation = Boolean(user?.stationName || user?.stationCode);
  const [overrideStation, setOverrideStation] = useState(!hasDefaultStation);
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMetadata((prev) => ({
        ...prev,
        stationName: prev.stationName || (user?.stationName ?? ""),
        stationCode: prev.stationCode || (user?.stationCode ?? ""),
        railwayZone: prev.railwayZone || (user?.railwayZone ?? ""),
        railwayDivision: prev.railwayDivision || (user?.railwayDivision ?? ""),
      }));
      setOverrideStation(!user?.stationName && !user?.stationCode);
    }
  }, [
    open,
    user?.stationName,
    user?.stationCode,
    user?.railwayZone,
    user?.railwayDivision,
  ]);

  if (!open) return null;

  const validateSelectedFile = (candidate: File): string | null => {
    const ext = candidate.name.slice(candidate.name.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return `Unsupported audio format '${ext || "unknown"}'. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`;
    }
    if (candidate.size === 0) {
      return "Selected audio file is empty.";
    }
    if (candidate.size > MAX_SIZE_BYTES) {
      return "Selected file exceeds the 100 MB development limit.";
    }
    return null;
  };

  const handleSelectFile = (candidate: File | null) => {
    setError(null);
    setSuccess(null);
    if (!candidate) return;
    const validationError = validateSelectedFile(candidate);
    if (validationError) {
      setFile(null);
      setError(validationError);
      return;
    }
    setFile(candidate);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    handleSelectFile(dropped);
  };

  const resetAndClose = () => {
    if (submitting) return;
    setFile(null);
    setMetadata(
      buildInitialMetadata(
        user?.stationName,
        user?.stationCode,
        user?.railwayZone,
        user?.railwayDivision
      )
    );
    setOverrideStation(!hasDefaultStation);
    setProgress(0);
    setError(null);
    setSuccess(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    setError(null);
    setSuccess(null);

    if (!file) {
      setError("Please select an audio recording file.");
      return;
    }
    if (!metadata.title.trim()) {
      setError("Recording title is required.");
      return;
    }
    if (!metadata.recordingDate) {
      setError("Recording date is required.");
      return;
    }
    if (!metadata.stationName.trim() && !metadata.stationCode.trim()) {
      setError("Provide at least a station name or station code.");
      return;
    }

    setSubmitting(true);
    setProgress(0);

    try {
      const created = await uploadRecording(file, metadata, setProgress, lang);
      setSuccess(`Uploaded "${created.title}" successfully.`);
      onUploaded(created);
      setFile(null);
      setMetadata(
      buildInitialMetadata(
        user?.stationName,
        user?.stationCode,
        user?.railwayZone,
        user?.railwayDivision
      )
    );
      setOverrideStation(!hasDefaultStation);
      setProgress(100);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || err.message || "Upload failed.");
      } else {
        setError(err instanceof Error ? err.message : "Upload failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Upload Voice Logger Recording
            </h3>
            <p className="text-xs text-slate-500">
              Supported formats: WAV, MP3, M4A, FLAC, OGG (max 100 MB).
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={submitting}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            aria-label="Close upload dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Drag & drop area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => !submitting && inputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition ${
              dragActive
                ? "border-slate-700 bg-slate-100"
                : "border-slate-300 bg-slate-50 hover:border-slate-400"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".wav,.mp3,.m4a,.flac,.ogg,audio/*"
              className="hidden"
              disabled={submitting}
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
            />
            {file ? (
              <div className="flex items-center justify-center gap-3 text-left">
                <FileAudio className="h-7 w-7 text-slate-700 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatFileSize(file.size)} · Click to replace
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Upload className="mx-auto h-6 w-6 text-slate-500" />
                <p className="text-sm font-medium text-slate-700">
                  Drag and drop audio file here, or click to browse
                </p>
                <p className="text-xs text-slate-500">
                  Original file is preserved unchanged as source evidence.
                </p>
              </div>
            )}
          </div>

          {submitting && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Uploading recording...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-slate-800 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Required Metadata */}
          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Required Metadata (User-Entered Source)
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">
                  Recording Title *
                </span>
                <input
                  type="text"
                  required
                  value={metadata.title}
                  onChange={(e) =>
                    setMetadata((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g. Morning shift SM-GK exchange"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  Recording Date *
                </span>
                <input
                  type="date"
                  required
                  value={metadata.recordingDate}
                  onChange={(e) =>
                    setMetadata((prev) => ({
                      ...prev,
                      recordingDate: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>

              <div className="block">
                <span className="text-xs font-medium text-slate-700">
                  LC Gate Number
                </span>
                <div className="mt-1 flex h-[38px] items-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 text-xs text-slate-500">
                  Auto-extracted from voice recording
                </div>
              </div>

              {hasDefaultStation && !overrideStation ? (
                <div className="sm:col-span-2 flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <div className="flex items-center gap-2 text-slate-700">
                    <MapPin className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      Station:{" "}
                      <strong className="text-slate-900">
                        {metadata.stationName || metadata.stationCode}
                        {metadata.stationName && metadata.stationCode
                          ? ` (${metadata.stationCode})`
                          : ""}
                      </strong>
                      {(metadata.railwayZone || metadata.railwayDivision) && (
                        <span className="text-slate-500">
                          {" · "}
                          {[metadata.railwayZone, metadata.railwayDivision]
                            .filter(Boolean)
                            .join(" / ")}
                        </span>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverrideStation(true)}
                    className="text-xs font-medium text-sky-700 hover:underline"
                  >
                    Change for this upload
                  </button>
                </div>
              ) : (
                <>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      Station Name *
                    </span>
                    <input
                      type="text"
                      value={metadata.stationName}
                      onChange={(e) =>
                        setMetadata((prev) => ({
                          ...prev,
                          stationName: e.target.value,
                        }))
                      }
                      placeholder="Station name (or provide code)"
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      Station Code
                    </span>
                    <input
                      type="text"
                      value={metadata.stationCode}
                      onChange={(e) =>
                        setMetadata((prev) => ({
                          ...prev,
                          stationCode: e.target.value,
                        }))
                      }
                      placeholder="e.g. BPL"
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-slate-500 focus:outline-none"
                    />
                  </label>
                </>
              )}
            </div>
          </div>

          {/* Optional Metadata */}
          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Optional Metadata
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(!hasDefaultStation || overrideStation) && (
                <>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      Railway Zone
                    </span>
                    <input
                      type="text"
                      value={metadata.railwayZone}
                      onChange={(e) =>
                        setMetadata((prev) => ({
                          ...prev,
                          railwayZone: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      Division
                    </span>
                    <input
                      type="text"
                      value={metadata.railwayDivision}
                      onChange={(e) =>
                        setMetadata((prev) => ({
                          ...prev,
                          railwayDivision: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                    />
                  </label>
                </>
              )}

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">
                  Source / Voice Logger Identifier
                </span>
                <input
                  type="text"
                  value={metadata.sourceIdentifier}
                  onChange={(e) =>
                    setMetadata((prev) => ({
                      ...prev,
                      sourceIdentifier: e.target.value,
                    }))
                  }
                  placeholder="e.g. VL-CH-03"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  Recording Start Time
                </span>
                <input
                  type="time"
                  value={metadata.recordingStartTime}
                  onChange={(e) =>
                    setMetadata((prev) => ({
                      ...prev,
                      recordingStartTime: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  Recording End Time
                </span>
                <input
                  type="time"
                  value={metadata.recordingEndTime}
                  onChange={(e) =>
                    setMetadata((prev) => ({
                      ...prev,
                      recordingEndTime: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">
                  Description / Remarks
                </span>
                <textarea
                  rows={2}
                  value={metadata.description}
                  onChange={(e) =>
                    setMetadata((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              {submitting ? "Uploading..." : "Upload Recording"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
