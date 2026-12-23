import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { CheckCircle2, Eye, RefreshCw, X } from "lucide-react";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { apiClient } from "../services/api";
import { getRecordingAudioUrl } from "../services/recordingService";

interface QueueItem {
  _id: string;
  recordingId: { _id: string; title: string; gateNumber?: string | null; stationName?: string | null };
  transactionId: { _id: string; transactionId: string; primaryTrainNumber?: string | null; gateNumber?: string | null };
  scenarioId?: string | null;
  complianceStatus?: string | null;
  reasons: string[];
  reviewStatus: string;
  assignedReviewerEmail?: string | null;
  latestComment?: string | null;
  createdAt: string;
}

interface ReviewBundle {
  item: QueueItem;
  recording: { _id: string; title: string; originalFilename: string } | null;
  transaction: { _id: string; transactionId: string; primaryTrainNumber?: string | null; gateNumber?: string | null; direction?: string | null } | null;
  events: Array<{ _id: string; eventType: string; speakerRole: string; timestamp: { start: number; end: number }; evidenceText: string }>;
  classification: { scenarioName?: string | null; classificationStatus: string; reasoningSummary?: string } | null;
  compliance: { overallStatus: string; evaluationSummary?: string; ruleSetVersion?: string } | null;
}

export function ReviewQueuePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const canReview = user?.role === "ADMIN" || user?.role === "REVIEWER";

  const [items, setItems] = useState<QueueItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [bundle, setBundle] = useState<ReviewBundle | null>(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiClient.get<{
        success: boolean;
        data: { items: QueueItem[] };
      }>("/api/review-queue", {
        params: statusFilter ? { status: statusFilter } : undefined,
      });
      setItems(data.data.items);
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? (err.response?.data as { message?: string } | undefined)?.message ||
              "Failed to load review queue."
          : "Failed to load review queue."
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const { data } = await apiClient.post<{ success: boolean; message: string }>(
        "/api/review-queue/sync"
      );
      setMessage(data.message);
      await load();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? (err.response?.data as { message?: string } | undefined)?.message ||
              "Sync failed."
          : "Sync failed."
      );
    } finally {
      setSyncing(false);
    }
  };

  const openWorkspace = async (id: string) => {
    setError(null);
    try {
      const { data } = await apiClient.get<{ success: boolean; data: ReviewBundle }>(
        `/api/review-queue/${encodeURIComponent(id)}`
      );
      setBundle(data.data);
      setComment(data.data.item.latestComment || "");
    } catch {
      setError("Failed to open review item.");
    }
  };

  const submitDecision = async (reviewStatus: string) => {
    if (!bundle) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch(`/api/review-queue/${encodeURIComponent(bundle.item._id)}`, {
        reviewStatus,
        comment: comment.trim() || undefined,
      });
      setMessage(`Marked review item as ${reviewStatus}.`);
      setBundle(null);
      await load();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? (err.response?.data as { message?: string } | undefined)?.message ||
              "Failed to submit decision."
          : "Failed to submit decision."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {t("rq.title")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Cases requiring authorised verification due to ambiguity, incomplete
            evidence, provisional rules, or potential deviations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="ASSIGNED">ASSIGNED</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
            <option value="APPROVED">APPROVED</option>
            <option value="CORRECTED">CORRECTED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="NEEDS_MORE_INFORMATION">NEEDS_MORE_INFORMATION</option>
          </select>
          {canReview && (
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Queue"}
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{t("rq.col.tx")}</th>
                <th className="px-4 py-3">{t("rq.col.recording")}</th>
                <th className="px-4 py-3">{t("rq.col.reasons")}</th>
                <th className="px-4 py-3">{t("rq.col.compliance")}</th>
                <th className="px-4 py-3">{t("rq.col.reviewStatus")}</th>
                <th className="px-4 py-3 text-right">{t("rq.col.action")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading review queue...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No items in the review queue. Click <strong>Sync Queue</strong>{" "}
                    to pull transactions requiring human verification.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                      {item.transactionId?.transactionId || "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <Link
                        to={`/recordings/${item.recordingId?._id}`}
                        className="hover:underline"
                      >
                        {item.recordingId?.title || "—"}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.reasons.join("; ")}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        variant={
                          item.complianceStatus === "COMPLIANT"
                            ? "compliant"
                            : item.complianceStatus === "POTENTIAL_DEVIATION"
                              ? "deviation"
                              : "review"
                        }
                        label={item.complianceStatus || "NOT_EVALUATED"}
                      />
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {item.reviewStatus}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void openWorkspace(item._id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Review Workspace Modal */}
      {bundle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Review Workspace — {bundle.transaction?.transactionId}
                </h3>
                <p className="text-xs text-slate-500">
                  {bundle.recording?.title} · AI status and human review decision
                  are stored separately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBundle(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-4 text-sm">
              {bundle.recording && (
                <audio
                  controls
                  className="w-full"
                  src={getRecordingAudioUrl(bundle.recording._id)}
                />
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-700">Scenario</div>
                  <div className="mt-1 text-slate-900">
                    {bundle.classification?.scenarioName || "Unclassified"} (
                    {bundle.classification?.classificationStatus || "UNCLASSIFIED"})
                  </div>
                  <div className="mt-1 text-slate-600">
                    {bundle.classification?.reasoningSummary}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-700">Compliance</div>
                  <div className="mt-1 text-slate-900">
                    {bundle.compliance?.overallStatus || "NOT_EVALUATED"}
                  </div>
                  <div className="mt-1 text-slate-600">
                    {bundle.compliance?.evaluationSummary}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Evidence Events ({bundle.events.length})
                </h4>
                <ul className="divide-y divide-slate-100 rounded border border-slate-200 text-xs">
                  {bundle.events.map((ev) => (
                    <li key={ev._id} className="px-3 py-2">
                      <span className="font-mono text-slate-500">
                        [{ev.timestamp.start.toFixed(1)}s]
                      </span>{" "}
                      <strong>{ev.speakerRole}</strong> · {ev.eventType}:{" "}
                      <span className="text-slate-700">{ev.evidenceText}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {canReview && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <textarea
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Reviewer notes / justification..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void submitDecision("APPROVED")}
                      className="rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void submitDecision("REJECTED")}
                      className="rounded-md bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void submitDecision("NEEDS_MORE_INFORMATION")}
                      className="rounded-md bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-700"
                    >
                      Request More Info
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
