import { Fragment, useState } from "react";
import { CheckCircle2, Edit3, ListTree, Play, X } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import type {
  CorrectEventPayload,
  EventCategory,
  ExtractionEnvelope,
  ExtractionFieldStatus,
  OperationalEventRecord,
} from "../types/extraction";
import { formatDateTime } from "../utils/format";

const EVENT_LABELS: Record<EventCategory, string> = {
  GATE_CLOSURE_INSTRUCTION: "Closure instruction",
  GATE_CLOSED_CONFIRMATION: "Closed confirmation",
  GATE_OPENING_PERMISSION: "Opening permission",
  GATE_OPENED_CONFIRMATION: "Opened confirmation",
  TRAIN_PASSAGE_STATEMENT: "Train passage",
  TRAIN_DEPARTURE_PASSAGE_NOTIFICATION: "Station departure notice",
  TRAIN_CANCELLATION_STATEMENT: "Cancellation statement",
  PREVIOUS_TRAIN_NOT_PASSED_STATEMENT: "Prev. train not passed",
  GATE_RE_CLOSURE_INSTRUCTION: "Re-closure instruction",
  GATE_RE_CLOSED_CONFIRMATION: "Re-closed confirmation",
  PN_COMMUNICATED: "PN communicated",
  OTHER_OPERATIONAL_COMMUNICATION: "Other operational",
  UNKNOWN: "Unknown",
};

const ALL_CATEGORIES = Object.keys(EVENT_LABELS) as EventCategory[];

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

function statusVariant(status: ExtractionFieldStatus) {
  if (status === "EXTRACTED") return "compliant" as const;
  if (status === "AMBIGUOUS" || status === "UNCERTAIN") return "review" as const;
  return "deviation" as const;
}

interface ExtractionPanelProps {
  hasTranscription: boolean;
  extracting: boolean;
  extractionData: ExtractionEnvelope | null;
  events: OperationalEventRecord[];
  extractMessage: string | null;
  extractError: string | null;
  onSeek: (start: number, end: number) => void;
  onCorrectEvent: (eventId: string, payload: CorrectEventPayload) => Promise<void>;
}

export function ExtractionPanel({
  hasTranscription,
  extracting,
  extractionData,
  events,
  extractMessage,
  extractError,
  onSeek,
  onCorrectEvent,
}: ExtractionPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingEvent, setEditingEvent] = useState<OperationalEventRecord | null>(
    null
  );
  const [saving, setSaving] = useState(false);

  const [editEventType, setEditEventType] = useState<EventCategory>("UNKNOWN");
  const [editTrain, setEditTrain] = useState("");
  const [editGate, setEditGate] = useState("");
  const [editDirection, setEditDirection] = useState<"" | "UP" | "DN">("");
  const [editMasterPn, setEditMasterPn] = useState("");
  const [editGatePn, setEditGatePn] = useState("");
  const [editStatus, setEditStatus] = useState<ExtractionFieldStatus>("EXTRACTED");
  const [editReason, setEditReason] = useState("");

  const latest = extractionData?.latest ?? null;
  const completed = extractionData?.latestCompleted ?? null;
  const status = extracting
    ? "PROCESSING"
    : extractionData?.status ?? "NOT_STARTED";

  const openEditor = (ev: OperationalEventRecord) => {
    setEditingEvent(ev);
    setEditEventType(ev.eventType);
    setEditTrain(ev.entities.trainNumber ?? "");
    setEditGate(ev.entities.gateNumber ?? "");
    setEditDirection(ev.entities.direction ?? "");
    setEditMasterPn(ev.entities.masterPN ?? "");
    setEditGatePn(ev.entities.gatePN ?? "");
    setEditStatus(ev.extractionStatus);
    setEditReason("");
  };

  const handleSaveCorrection = async () => {
    if (!editingEvent) return;
    setSaving(true);
    try {
      await onCorrectEvent(editingEvent._id, {
        eventType: editEventType,
        trainNumber: editTrain.trim() || null,
        gateNumber: editGate.trim() || null,
        direction: editDirection || null,
        masterPN: editMasterPn.trim() || null,
        gatePN: editGatePn.trim() || null,
        extractionStatus: editStatus,
        reason: editReason.trim() || undefined,
      });
      setEditingEvent(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ListTree className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Operational Information &amp; Event Extraction
          </h3>
          {status === "COMPLETED" && (
            <StatusBadge variant="compliant" label="Completed" />
          )}
          {status === "PROCESSING" && (
            <StatusBadge variant="loading" label="Extracting" />
          )}
          {status === "FAILED" && (
            <StatusBadge variant="deviation" label="Failed" />
          )}
          {status === "NOT_STARTED" && (
            <StatusBadge variant="review" label="Not Started" />
          )}
        </div>

        {completed && (
          <span className="text-xs text-slate-500">
            {events.length} event{events.length === 1 ? "" : "s"} ·{" "}
            {completed.modelName} · Attempt #{completed.attemptNumber}
          </span>
        )}
      </div>

      {extractMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{extractMessage}</span>
        </div>
      )}

      {(extractError || (latest?.status === "FAILED" && latest.errorMessage)) && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {extractError || latest?.errorMessage}
        </div>
      )}

      {!hasTranscription ? (
        <p className="text-sm text-slate-500">
          Run <strong>Transcribe Audio</strong> first to generate a transcript
          before extracting operational events.
        </p>
      ) : extracting ? (
        <p className="text-sm text-slate-500">
          Extracting railway entities and timestamped operational events from the
          transcript...
        </p>
      ) : completed ? (
        <div className="space-y-5">
          {!completed.speakerAttributionAvailable && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
              Speaker diarization was unavailable for this extraction run. Speaker
              roles are shown as <strong>UNKNOWN</strong> rather than guessed.
            </div>
          )}

          {/* Extracted Entities Summary */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Extracted Entities ({completed.entities.length})
            </h4>
            {completed.entities.length === 0 ? (
              <p className="text-sm text-slate-500">
                No structured railway entities detected in the transcript.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {completed.entities.map((ent, idx) => (
                  <button
                    key={`${ent.fieldType}-${ent.value ?? "none"}-${idx}`}
                    type="button"
                    onClick={() => onSeek(ent.evidence.start, ent.evidence.end)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs hover:bg-slate-100"
                    title={ent.evidence.text}
                  >
                    <span className="font-semibold text-slate-700">
                      {ent.fieldType}:
                    </span>
                    <span className="font-mono text-slate-900">
                      {ent.value ?? "—"}
                    </span>
                    <StatusBadge
                      variant={statusVariant(ent.extractionStatus)}
                      label={ent.extractionStatus}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Operational Events Table */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Operational Events ({events.length})
            </h4>
            {events.length === 0 ? (
              <p className="text-sm text-slate-500">
                No operational events extracted.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Time</th>
                      <th className="px-3 py-2.5">Speaker</th>
                      <th className="px-3 py-2.5">Event</th>
                      <th className="px-3 py-2.5">Train</th>
                      <th className="px-3 py-2.5">Gate</th>
                      <th className="px-3 py-2.5">Dir</th>
                      <th className="px-3 py-2.5">PN</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {events.map((ev) => {
                      const isSelected = selectedId === ev._id;
                      const pnSummary = [
                        ev.entities.masterPN ? `M:${ev.entities.masterPN}` : null,
                        ev.entities.gatePN ? `G:${ev.entities.gatePN}` : null,
                      ]
                        .filter(Boolean)
                        .join(" ");

                      return (
                        <Fragment key={ev._id}>
                          <tr
                            onClick={() =>
                              setSelectedId(isSelected ? null : ev._id)
                            }
                            className={`cursor-pointer transition ${
                              isSelected ? "bg-sky-50" : "hover:bg-slate-50"
                            }`}
                          >
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600">
                              {formatTs(ev.timestamp.start)}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-slate-800">
                              {ev.speakerRole}
                              {ev.speakerId ? (
                                <span className="ml-1 text-[10px] text-slate-500">
                                  ({ev.speakerId})
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-slate-900">
                              {EVENT_LABELS[ev.eventType]}
                              {ev.isHumanCorrected && (
                                <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                                  Corrected
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">
                              {ev.entities.trainNumber || "—"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">
                              {ev.entities.gateNumber || "—"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">
                              {ev.entities.direction || "—"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">
                              {pnSummary || "—"}
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusBadge
                                variant={statusVariant(ev.extractionStatus)}
                                label={ev.extractionStatus}
                              />
                            </td>
                            <td
                              className="px-3 py-2.5 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onSeek(ev.timestamp.start, ev.timestamp.end)
                                }
                                className="mr-1 rounded p-1 text-slate-600 hover:bg-slate-200"
                                title="Play evidence audio"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditor(ev)}
                                className="rounded p-1 text-slate-600 hover:bg-slate-200"
                                title="Correct extracted event"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                          {isSelected && (
                            <tr key={`${ev._id}-detail`} className="bg-slate-50">
                              <td colSpan={9} className="px-4 py-3 space-y-2">
                                <div>
                                  <span className="font-semibold text-slate-700">
                                    Verbatim Evidence ({formatTs(ev.timestamp.start)}{" "}
                                    – {formatTs(ev.timestamp.end)}):
                                  </span>{" "}
                                  <span className="text-slate-800">
                                    {ev.evidenceText}
                                  </span>
                                </div>
                                {ev.notes && (
                                  <div className="text-amber-800">{ev.notes}</div>
                                )}
                                {ev.humanCorrections.length > 0 && (
                                  <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-[11px] text-emerald-800 space-y-1">
                                    <div className="font-semibold">
                                      Audit History (Original AI preserved):
                                    </div>
                                    {ev.humanCorrections.map((c, i) => (
                                      <div key={i}>
                                        {c.field}:{" "}
                                        <code>{c.originalValue ?? "null"}</code> →{" "}
                                        <code>{c.correctedValue ?? "null"}</code>
                                        {c.reason ? ` (${c.reason})` : ""} ·{" "}
                                        {formatDateTime(c.correctedAt)}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          No extraction results yet. Click{" "}
          <strong>Extract Operational Events</strong> to identify railway entities
          and timestamped communication events.
        </p>
      )}

      {/* Correction Modal */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h4 className="text-sm font-semibold text-slate-900">
                Correct Extracted Event (Audited Override)
              </h4>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-sm">
              <div className="rounded bg-slate-50 p-2.5 text-xs text-slate-600">
                <strong>Evidence:</strong> {editingEvent.evidenceText}
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  Event Type
                </span>
                <select
                  value={editEventType}
                  onChange={(e) =>
                    setEditEventType(e.target.value as EventCategory)
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  {ALL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {EVENT_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Train Number
                  </span>
                  <input
                    type="text"
                    value={editTrain}
                    onChange={(e) => setEditTrain(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    LC Gate Number
                  </span>
                  <input
                    type="text"
                    value={editGate}
                    onChange={(e) => setEditGate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Direction
                  </span>
                  <select
                    value={editDirection}
                    onChange={(e) =>
                      setEditDirection(e.target.value as "" | "UP" | "DN")
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">Unknown / None</option>
                    <option value="UP">UP</option>
                    <option value="DN">DN</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Extraction Status
                  </span>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as ExtractionFieldStatus)
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="EXTRACTED">EXTRACTED</option>
                    <option value="UNCERTAIN">UNCERTAIN</option>
                    <option value="AMBIGUOUS">AMBIGUOUS</option>
                    <option value="NOT_FOUND">NOT_FOUND</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Master PN
                  </span>
                  <input
                    type="text"
                    value={editMasterPn}
                    onChange={(e) => setEditMasterPn(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Gate PN
                  </span>
                  <input
                    type="text"
                    value={editGatePn}
                    onChange={(e) => setEditGatePn(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  Reason (Optional)
                </span>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Why this correction was made"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                disabled={saving}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCorrection()}
                disabled={saving}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Correction"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
