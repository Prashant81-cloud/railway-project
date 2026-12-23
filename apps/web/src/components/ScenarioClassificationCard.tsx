import { useEffect, useState } from "react";
import axios from "axios";
import { AlertTriangle, Compass, Play, ThumbsDown, ThumbsUp } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import {
  classifyTransaction,
  getTransactionClassification,
  listScenarioDefinitions,
  reviewTransactionClassification,
} from "../services/scenarioService";
import type {
  GateNormalState,
  ScenarioClassificationRecord,
  ScenarioDefinition,
  ScenarioId,
} from "../types/scenario";

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

function statusVariant(status: ScenarioClassificationRecord["classificationStatus"]) {
  if (status === "CLASSIFIED") return "compliant" as const;
  if (status === "AMBIGUOUS" || status === "UNCLASSIFIED") return "deviation" as const;
  return "review" as const;
}

interface ScenarioClassificationCardProps {
  transactionId: string;
  onSeek: (start: number, end: number) => void;
}

export function ScenarioClassificationCard({
  transactionId,
  onSeek,
}: ScenarioClassificationCardProps) {
  const [classification, setClassification] =
    useState<ScenarioClassificationRecord | null>(null);
  const [definitions, setDefinitions] = useState<ScenarioDefinition[]>([]);
  const [gateState, setGateState] = useState<"" | GateNormalState>("");
  const [overrideScenario, setOverrideScenario] = useState<"" | ScenarioId>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      getTransactionClassification(transactionId).catch(() => null),
      listScenarioDefinitions().catch(() => []),
    ]).then(([cls, defs]) => {
      if (!active) return;
      if (cls?.latest) {
        setClassification(cls.latest);
        setGateState(cls.latest.gateNormalStateInput ?? "");
      }
      setDefinitions(defs);
    });
    return () => {
      active = false;
    };
  }, [transactionId]);

  const handleClassify = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await classifyTransaction(
        transactionId,
        gateState || null
      );
      setClassification(result);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          (err.response?.data as { message?: string } | undefined)?.message ||
            "Scenario classification failed."
        );
      } else {
        setError("Scenario classification failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (payload: Parameters<typeof reviewTransactionClassification>[1]) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await reviewTransactionClassification(transactionId, payload);
      setClassification(updated);
      setOverrideScenario("");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          (err.response?.data as { message?: string } | undefined)?.message ||
            "Failed to save review."
        );
      } else {
        setError("Failed to save review.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Compass className="h-4 w-4 text-slate-600" />
          <span className="font-semibold text-slate-900">
            Scenario Classification (Provisional)
          </span>
          {classification && (
            <StatusBadge
              variant={statusVariant(classification.classificationStatus)}
              label={classification.classificationStatus}
            />
          )}
          {classification?.isStale && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
              Stale — Reclassify Recommended
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={gateState}
            onChange={(e) => setGateState(e.target.value as "" | GateNormalState)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            title="Verified gate normal operating state"
          >
            <option value="">Gate state: Unverified</option>
            <option value="NORMALLY_OPEN">Normally Open</option>
            <option value="NORMALLY_CLOSED">Normally Closed</option>
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClassify()}
            className="rounded bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Classifying..." : "Identify Scenario"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
          {error}
        </div>
      )}

      {!classification ? (
        <p className="text-slate-500">
          Not yet classified. Select verified gate normal state (if known) and
          click <strong>Identify Scenario</strong>. Scenario identification is
          separate from railway compliance evaluation.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2">
            <div>
              <div className="font-semibold text-slate-900">
                {classification.scenarioName ?? "No single scenario assigned"}
              </div>
              <div className="text-[11px] text-slate-500">
                {classification.scenarioId ?? "—"} · v
                {classification.scenarioDefinitionVersion} · Review:{" "}
                {classification.reviewedStatus}
              </div>
            </div>
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
              PROVISIONAL
            </span>
          </div>

          <p className="text-slate-700">{classification.reasoningSummary}</p>

          {classification.supportingEvidence.length > 0 && (
            <div>
              <div className="mb-1 font-semibold text-slate-700">
                Supporting Evidence
              </div>
              <ul className="space-y-1">
                {classification.supportingEvidence.map((ev, idx) => (
                  <li
                    key={`${ev.eventId}-${idx}`}
                    className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSeek(ev.start, ev.end)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                    >
                      <Play className="h-2.5 w-2.5" />
                      {formatTs(ev.start)}
                    </button>
                    <span className="font-medium text-slate-800">
                      {ev.eventType}
                    </span>
                    <span className="text-slate-600">{ev.evidenceText}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {classification.missingEvidence.length > 0 && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-amber-800">
              <div className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Missing Evidence
              </div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {classification.missingEvidence.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {classification.contradictoryEvidence.length > 0 && (
            <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">
              <div className="font-semibold">Contradictory Evidence</div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {classification.contradictoryEvidence.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          {classification.alternativeScenarios.length > 0 && (
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <div className="font-semibold text-slate-700">
                Alternative Candidate Scenarios
              </div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-600">
                {classification.alternativeScenarios.map((alt) => (
                  <li key={alt.scenarioId}>
                    <strong>{alt.scenarioName}</strong> — {alt.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Reviewer Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void handleReview({
                  reviewedStatus: "APPROVED",
                  note: "Classification approved by reviewer.",
                })
              }
              className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <ThumbsUp className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void handleReview({
                  reviewedStatus: "REJECTED",
                  note: "Classification rejected by reviewer.",
                })
              }
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <ThumbsDown className="h-3 w-3" />
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void handleReview({
                  classificationStatus: "INSUFFICIENT_EVIDENCE",
                  reviewedStatus: "CORRECTED",
                  note: "Marked insufficient evidence.",
                })
              }
              className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              Insufficient Evidence
            </button>

            {definitions.length > 0 && (
              <div className="flex items-center gap-1">
                <select
                  value={overrideScenario}
                  onChange={(e) =>
                    setOverrideScenario(e.target.value as "" | ScenarioId)
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">Override scenario...</option>
                  {definitions.map((d) => (
                    <option key={d.scenarioId} value={d.scenarioId}>
                      {d.scenarioName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!overrideScenario || busy}
                  onClick={() =>
                    void handleReview({
                      scenarioId: overrideScenario as ScenarioId,
                      classificationStatus: "CLASSIFIED",
                      reviewedStatus: "CORRECTED",
                      note: "Manually overridden by reviewer.",
                    })
                  }
                  className="rounded bg-slate-800 px-2.5 py-1 font-medium text-white disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
