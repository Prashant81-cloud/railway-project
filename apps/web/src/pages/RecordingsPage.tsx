import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { ConfirmDeleteModal } from "../components/ConfirmDeleteModal";
import { ProcessingStatusBadge } from "../components/ProcessingStatusBadge";
import { UploadRecordingModal } from "../components/UploadRecordingModal";
import { useLanguage } from "../context/LanguageContext";
import { deleteRecording, listRecordings } from "../services/recordingService";
import type {
  PaginationMeta,
  ProcessingStatus,
  Recording,
  RecordingsSummary,
} from "../types/recording";
import { formatDate, formatDuration, formatFileSize } from "../utils/format";

const EMPTY_SUMMARY: RecordingsSummary = {
  total: 0,
  readyForProcessing: 0,
  processing: 0,
  failed: 0,
  reviewRequired: 0,
};

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 1,
};

export function RecordingsPage() {
  const { t } = useLanguage();
  const [items, setItems] = useState<Recording[]>([]);
  const [summary, setSummary] = useState<RecordingsSummary>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ProcessingStatus | "">("");
  const [station, setStation] = useState("");
  const [gateNumber, setGateNumber] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Recording | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listRecordings({
        page,
        limit: 10,
        search,
        status,
        station,
        gateNumber,
        fromDate,
        toDate,
      });
      setItems(data.items);
      setPagination(data.pagination);
      setSummary(data.summary);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || err.message || "Failed to load recordings.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load recordings.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, status, station, gateNumber, fromDate, toDate]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  // Auto-poll every 3s while any recording is running the automatic AI pipeline
  const hasProcessing = items.some((r) => r.processingStatus === "PROCESSING");
  useEffect(() => {
    if (!hasProcessing) return;
    const timer = window.setInterval(() => {
      void fetchList();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasProcessing, fetchList]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setFeedback(null);
    try {
      await deleteRecording(deleteTarget._id);
      setFeedback(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await fetchList();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || "Failed to delete recording.");
      } else {
        setError("Failed to delete recording.");
      }
    } finally {
      setDeleting(false);
    }
  };

  const resetFilters = () => {
    setSearch("");
    setStatus("");
    setStation("");
    setGateNumber("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const summaryCards = [
    { label: t("dash.kpi.totalRecordings"), value: summary.total },
    { label: t("dash.kpi.awaitingProcessing"), value: summary.readyForProcessing },
    { label: t("rec.processing"), value: summary.processing },
    { label: t("dash.kpi.failedRecordings"), value: summary.failed },
    { label: t("dash.kpi.awaitingReview"), value: summary.reviewRequired },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {t("rec.title")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {t("rec.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchList()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            {t("dash.refresh")}
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            {t("rec.uploadBtn")}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs font-medium text-slate-500">{card.label}</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900">
              {card.value}
            </div>
          </div>
        ))}
      </section>

      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {feedback}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Filters */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, filename, station, gate..."
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ProcessingStatus | "");
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="UPLOADED">Uploaded</option>
            <option value="VALIDATING">Validating</option>
            <option value="READY_FOR_PROCESSING">Ready for Processing</option>
            <option value="PROCESSING">Processing</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="REVIEW_REQUIRED">Review Required</option>
          </select>

          <input
            type="text"
            value={station}
            onChange={(e) => {
              setStation(e.target.value);
              setPage(1);
            }}
            placeholder="Station filter"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />

          <input
            type="text"
            value={gateNumber}
            onChange={(e) => {
              setGateNumber(e.target.value);
              setPage(1);
            }}
            placeholder="Gate filter"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={resetFilters}
            className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Reset Filters
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-2">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </label>
          <label className="flex items-center gap-2">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </label>
        </div>
      </section>

      {/* Recordings Table */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{t("rec.col.title")}</th>
                <th className="px-4 py-3">{t("rec.col.filename")}</th>
                <th className="px-4 py-3">{t("rec.col.station")}</th>
                <th className="px-4 py-3">{t("rec.col.gate")}</th>
                <th className="px-4 py-3">{t("rec.col.date")}</th>
                <th className="px-4 py-3">{t("rec.col.size")}</th>
                <th className="px-4 py-3">{t("rec.col.duration")}</th>
                <th className="px-4 py-3">{t("rec.col.status")}</th>
                <th className="px-4 py-3 text-right">{t("rec.col.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    Loading recordings...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No recordings found. Upload a voice logger recording to get
                    started.
                  </td>
                </tr>
              ) : (
                items.map((rec) => (
                  <tr key={rec._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/recordings/${rec._id}`}
                        className="hover:underline"
                      >
                        {rec.title}
                      </Link>
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-slate-600">
                      {rec.originalFilename}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {rec.stationName || rec.stationCode || "—"}
                      {rec.stationName && rec.stationCode
                        ? ` (${rec.stationCode})`
                        : ""}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {rec.gateNumber ? (
                        rec.gateNumber
                      ) : rec.extractedGateNumbers && rec.extractedGateNumbers.length > 0 ? (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <span className="font-medium text-slate-800">
                            {rec.extractedGateNumbers.join(", ")}
                          </span>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                            extracted
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDate(rec.recordingDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatFileSize(rec.fileSize)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDuration(rec.durationSeconds)}
                    </td>
                    <td className="px-4 py-3">
                      <ProcessingStatusBadge status={rec.processingStatus} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {rec.processingStatus === "PROCESSING" ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700"
                            title="Running full AI pipeline (Prepare → Transcribe → Diarize → Extract → Reconstruct → Classify → Evaluate)"
                          >
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span className="hidden xl:inline">Processing</span>
                          </span>
                        ) : (
                          <Link
                            to={`/recordings/${rec._id}`}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            title="View recording"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Delete recording"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages} · {pagination.total}{" "}
            matching recording{pagination.total === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <UploadRecordingModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setFeedback("Recording uploaded successfully.");
          setPage(1);
          void fetchList();
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Recording"
        description={`Are you sure you want to delete "${deleteTarget?.title ?? ""}"? Both the stored original audio and any prepared WAV artifact will be removed.`}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
