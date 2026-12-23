import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Play,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { ComplianceCard } from "./ComplianceCard";
import { ScenarioClassificationCard } from "./ScenarioClassificationCard";
import { StatusBadge } from "./StatusBadge";
import type {
  RecordingTransactionsEnvelope,
  TransactionRecord,
  TransactionStatus,
  UpdateTransactionPayload,
} from "../types/transaction";
import { formatDateTime } from "../utils/format";

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

function statusVariant(status: TransactionStatus) {
  if (status === "RECONSTRUCTED") return "compliant" as const;
  if (status === "INCOMPLETE" || status === "NEEDS_REVIEW") return "review" as const;
  return "deviation" as const;
}

interface TransactionsPanelProps {
  hasEvents: boolean;
  reconstructing: boolean;
  data: RecordingTransactionsEnvelope | null;
  message: string | null;
  error: string | null;
  onSeek: (start: number, end: number) => void;
  onUpdateTransaction: (
    txId: string,
    payload: UpdateTransactionPayload
  ) => Promise<void>;
}

export function TransactionsPanel({
  hasEvents,
  reconstructing,
  data,
  message,
  error,
  onSeek,
  onUpdateTransaction,
}: TransactionsPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const transactions: TransactionRecord[] = data?.transactions ?? [];
  const unassigned = data?.unassigned ?? [];

  const runAction = async (txId: string, payload: UpdateTransactionPayload) => {
    setBusyId(txId);
    try {
      await onUpdateTransaction(txId, payload);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <GitBranch className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Reconstructed Operational Transactions
          </h3>
          {reconstructing ? (
            <StatusBadge variant="loading" label="Reconstructing" />
          ) : data?.run ? (
            <StatusBadge variant="compliant" label="Completed" />
          ) : (
            <StatusBadge variant="review" label="Not Started" />
          )}
        </div>

        {data?.run && (
          <span className="text-xs text-slate-500">
            {transactions.length} transaction{transactions.length === 1 ? "" : "s"} ·{" "}
            {unassigned.length} unassigned · Attempt #{data.run.attemptNumber}
          </span>
        )}
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {!hasEvents ? (
        <p className="text-sm text-slate-500">
          Run <strong>Extract Operational Events</strong> first before
          reconstructing transactions.
        </p>
      ) : reconstructing ? (
        <p className="text-sm text-slate-500">
          Correlating operational events into logical transactions...
        </p>
      ) : !data?.run ? (
        <p className="text-sm text-slate-500">
          No transactions reconstructed yet. Click{" "}
          <strong>Reconstruct Transactions</strong> to group related
          communication events without merging distinct trains or gates.
        </p>
      ) : (
        <div className="space-y-5">
          {transactions.length === 0 ? (
            <p className="text-sm text-slate-500">
              No transactions could be formed from the extracted events. Review
              the unassigned events below.
            </p>
          ) : (
            <div className="space-y-3">
              {transactions.map((tx) => {
                const isExpanded = expandedId === tx._id;
                const label = [
                  tx.primaryTrainNumber ? `TRAIN ${tx.primaryTrainNumber}` : "TRAIN ?",
                  tx.gateNumber ? `GATE ${tx.gateNumber}` : "GATE ?",
                  tx.direction ? tx.direction : null,
                ]
                  .filter(Boolean)
                  .join(" / ");

                return (
                  <div
                    key={tx._id}
                    className="rounded-md border border-slate-200 bg-slate-50/60"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : tx._id)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {tx.transactionId}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {label}
                        </span>
                        <StatusBadge
                          variant={statusVariant(tx.transactionStatus)}
                          label={tx.transactionStatus}
                        />
                        <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          Review: {tx.reviewStatus}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500">
                        {formatTs(tx.startTime)} – {formatTs(tx.endTime)} ·{" "}
                        {tx.eventIds.length} event
                        {tx.eventIds.length === 1 ? "" : "s"} · Correlation:{" "}
                        {tx.correlationStrength}
                        {tx.correlationConfidence != null
                          ? ` (${Math.round(tx.correlationConfidence * 100)}%)`
                          : ""}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-white p-4 space-y-4">
                        {/* Review Controls */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === tx._id}
                            onClick={() =>
                              void runAction(tx._id, {
                                reviewStatus: "APPROVED",
                                note: "Approved during human review.",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tx._id}
                            onClick={() =>
                              void runAction(tx._id, {
                                reviewStatus: "REJECTED",
                                note: "Rejected during human review.",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <ThumbsDown className="h-3.5 w-3.5" />
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tx._id}
                            onClick={() =>
                              void runAction(tx._id, {
                                transactionStatus: "INCOMPLETE",
                                note: "Marked incomplete during review.",
                              })
                            }
                            className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Mark Incomplete
                          </button>
                        </div>

                        {/* Chronological Event Timeline */}
                        <div>
                          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Chronological Event Timeline
                          </h4>
                          <ul className="divide-y divide-slate-100 rounded border border-slate-200">
                            {tx.eventIds.map((ev) => (
                              <li
                                key={ev._id}
                                className="flex flex-wrap items-start gap-2.5 px-3 py-2.5 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSeek(ev.timestamp.start, ev.timestamp.end)
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-slate-700 hover:bg-slate-200"
                                >
                                  <Play className="h-3 w-3" />
                                  {formatTs(ev.timestamp.start)}
                                </button>
                                <span className="shrink-0 font-semibold text-slate-700">
                                  {ev.speakerRole}
                                </span>
                                <span className="shrink-0 font-medium text-slate-900">
                                  {ev.eventType}
                                </span>
                                <span className="flex-1 text-slate-600">
                                  {ev.evidenceText}
                                </span>
                                <button
                                  type="button"
                                  disabled={busyId === tx._id}
                                  onClick={() =>
                                    void runAction(tx._id, {
                                      removeEventId: ev._id,
                                      note: "Removed event from transaction.",
                                    })
                                  }
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  title="Remove event from this transaction"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Scenario Identification (Phase 7 — provisional, separate from compliance) */}
                        <ScenarioClassificationCard
                          transactionId={tx._id}
                          onSeek={onSeek}
                        />

                        {/* Compliance Evaluation (Phase 8 — deterministic rule engine) */}
                        <ComplianceCard
                          transactionId={tx._id}
                          onSeek={onSeek}
                        />

                        {/* Evidence & Ambiguity */}
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                          <div className="rounded border border-slate-200 bg-slate-50 p-3">
                            <div className="font-semibold text-slate-700">
                              Correlation Evidence
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                              {tx.correlationEvidence.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          </div>

                          {tx.ambiguityReasons.length > 0 && (
                            <div className="rounded border border-amber-200 bg-amber-50 p-3">
                              <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Reasons for Review
                              </div>
                              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-800">
                                {tx.ambiguityReasons.map((item, idx) => (
                                  <li key={idx}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {tx.auditHistory.length > 0 && (
                          <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-800 space-y-1">
                            <div className="font-semibold">
                              Audit History (Original AI reconstruction preserved):
                            </div>
                            {tx.auditHistory.map((h, i) => (
                              <div key={i}>
                                {h.action} ({h.field ?? "—"}):{" "}
                                <code>{h.originalValue ?? "null"}</code> →{" "}
                                <code>{h.correctedValue ?? "null"}</code>
                                {h.note ? ` · ${h.note}` : ""} ·{" "}
                                {formatDateTime(h.timestamp)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Unassigned Events */}
          {unassigned.length > 0 && (
            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                Unassigned Events ({unassigned.length})
              </h4>
              <ul className="divide-y divide-amber-100 rounded-md border border-amber-200 bg-amber-50/40">
                {unassigned.map(({ event: ev, reason }) => (
                  <li
                    key={ev._id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSeek(ev.timestamp.start, ev.timestamp.end)
                          }
                          className="rounded border border-amber-200 bg-white px-2 py-0.5 font-mono text-slate-700"
                        >
                          {formatTs(ev.timestamp.start)}
                        </button>
                        <span className="font-semibold text-slate-800">
                          {ev.speakerRole}
                        </span>
                        <span className="font-medium text-slate-900">
                          {ev.eventType}
                        </span>
                        <span className="text-slate-700">{ev.evidenceText}</span>
                      </div>
                      <div className="text-amber-800">{reason}</div>
                    </div>

                    {transactions.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={assignTarget[ev._id] ?? ""}
                          onChange={(e) =>
                            setAssignTarget((prev) => ({
                              ...prev,
                              [ev._id]: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">Assign to...</option>
                          {transactions.map((tx) => (
                            <option key={tx._id} value={tx._id}>
                              {tx.transactionId} (T:{tx.primaryTrainNumber ?? "?"} / G:
                              {tx.gateNumber ?? "?"})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!assignTarget[ev._id] || busyId !== null}
                          onClick={() =>
                            void runAction(assignTarget[ev._id], {
                              addEventId: ev._id,
                              note: "Assigned unassigned event during human review.",
                            })
                          }
                          className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Assign
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
