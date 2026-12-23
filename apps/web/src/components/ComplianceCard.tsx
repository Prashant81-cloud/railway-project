import { useEffect, useState } from "react";
import axios from "axios";
import { AlertTriangle, Play, Scale } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import {
  evaluateTransactionCompliance,
  getTransactionCompliance,
} from "../services/complianceService";
import type {
  CheckStatus,
  ComplianceResultRecord,
  ComplianceStatus,
} from "../types/compliance";

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

function overallVariant(status: ComplianceStatus) {
  if (status === "COMPLIANT") return "compliant" as const;
  if (status === "POTENTIAL_DEVIATION") return "deviation" as const;
  return "review" as const;
}

function checkVariant(status: CheckStatus) {
  if (status === "PASS") return "compliant" as const;
  if (status === "FAIL") return "deviation" as const;
  return "review" as const;
}

interface ComplianceCardProps {
  transactionId: string;
  onSeek: (start: number, end: number) => void;
}

export function ComplianceCard({ transactionId, onSeek }: ComplianceCardProps) {
  const [result, setResult] = useState<ComplianceResultRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getTransactionCompliance(transactionId)
      .then((data) => {
        if (active && data.latest) setResult(data.latest);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [transactionId]);

  const handleEvaluate = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await evaluateTransactionCompliance(transactionId);
      setResult(updated);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          (err.response?.data as { message?: string } | undefined)?.message ||
            "Compliance evaluation failed."
        );
      } else {
        setError("Compliance evaluation failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Scale className="h-4 w-4 text-slate-600" />
          <span className="font-semibold text-slate-900">
            Compliance Evaluation (Deterministic Rule Engine)
          </span>
          {result && (
            <StatusBadge
              variant={overallVariant(result.overallStatus)}
              label={result.overallStatus}
            />
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEvaluate()}
          className="rounded bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? "Evaluating..." : "Evaluate Compliance"}
        </button>
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
          {error}
        </div>
      )}

      {!result ? (
        <p className="text-slate-500">
          Not yet evaluated. Ensure a scenario is identified first, then click{" "}
          <strong>Evaluate Compliance</strong>. Provisional rules never issue
          definitive verdicts.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="rounded border border-slate-200 bg-white px-3 py-2 text-slate-700">
            <div className="font-medium text-slate-900">
              {result.evaluationSummary}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Passed: {result.passedChecks} · Failed: {result.failedChecks} ·
              Review Required: {result.reviewRequiredChecks} · Rule Set:{" "}
              <code>{result.ruleSetVersion}</code>
            </div>
          </div>

          {result.individualRuleResults.length > 0 && (
            <ul className="space-y-2">
              {result.individualRuleResults.map((chk, idx) => (
                <li
                  key={`${chk.ruleId}-${idx}`}
                  className="rounded border border-slate-200 bg-white p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">
                        {chk.ruleId} v{chk.ruleVersion}
                      </span>
                      <span className="font-medium text-slate-900">
                        {chk.ruleName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          chk.verificationStatus === "VERIFIED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {chk.verificationStatus}
                      </span>
                    </div>
                    <StatusBadge
                      variant={checkVariant(chk.status)}
                      label={chk.status}
                    />
                  </div>
                  <div className="text-slate-600">
                    <strong>Expected:</strong> {chk.expectedCondition} ·{" "}
                    <strong>Observed:</strong> {chk.actualObservedCondition}
                  </div>
                  <div className="text-slate-700">{chk.explanation}</div>
                  {chk.reasonForReview && (
                    <div className="text-amber-800">{chk.reasonForReview}</div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      Source: {chk.sourceDocument}
                      {chk.sourceSection ? ` (${chk.sourceSection})` : ""}
                    </span>
                    {chk.evidenceTimestamps.map((ts, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onSeek(ts.start, ts.end)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700"
                      >
                        <Play className="h-2.5 w-2.5" />
                        {formatTs(ts.start)}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {result.missingEvidence.length > 0 && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-amber-800">
              <div className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Missing Evidence
              </div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {result.missingEvidence.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {result.limitations.length > 0 && (
            <div className="rounded border border-slate-200 bg-slate-100 p-2.5 text-[11px] text-slate-600">
              <strong>Evidence Limitations:</strong>{" "}
              {result.limitations.join(" ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
