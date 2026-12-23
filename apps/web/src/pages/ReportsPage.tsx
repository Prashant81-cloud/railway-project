import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, ExternalLink, FileText, RefreshCw, Search } from "lucide-react";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { apiClient, TOKEN_STORAGE_KEY } from "../services/api";

interface DailyRow {
  date: string;
  gatesMonitored: number;
  conversationsAnalysed: number;
  totalTransactions: number;
  compliant: number;
  protocolDeviations: number;
  timingDeviations: number;
  pnDeviations: number;
  sequenceDeviations: number;
  manualReviews: number;
}

interface GateRow {
  gateNumber: string;
  station: string;
  totalTransactions: number;
  compliant: number;
  potentialDeviations: number;
  reviewRequired: number;
  notEvaluated: number;
}

interface ExceptionRow {
  reportDate: string;
  recordingId: string;
  recordingTitle: string;
  transactionObjectId: string;
  transactionId: string;
  station: string;
  gateNumber: string;
  trainNumber: string;
  direction: string;
  scenarioName: string;
  communicationType: string;
  complianceStatus: string;
  transactionAssociationStatus: string;
  ruleInvolved: string;
  masterPN: string;
  gatePN: string;
  instructionTime: number | null;
  confirmationTime: number | null;
  observedIntervalSeconds: number | null;
  expectedInterval: string;
  evidenceStatus: string;
  transcriptExcerpt: string;
  reviewStatus: string;
}

interface SearchResults {
  recordings: Array<{ _id: string; title: string; stationName?: string; gateNumber?: string }>;
  transactions: Array<{ _id: string; recordingId: string; transactionId: string; primaryTrainNumber?: string; gateNumber?: string; direction?: string }>;
  events: Array<{ _id: string; recordingId: string; eventType: string; evidenceText: string; entities: { masterPN?: string; gatePN?: string; trainNumber?: string; gateNumber?: string } }>;
}

export function ReportsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const canExport = user?.role === "ADMIN" || user?.role === "REVIEWER";

  const [daily, setDaily] = useState<DailyRow[]>([]);
  const [gates, setGates] = useState<GateRow[]>([]);
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params: Record<string, string> = {};
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;

    try {
      const [dRes, gRes, eRes] = await Promise.all([
        apiClient.get<{ success: boolean; data: DailyRow[] }>(
          "/api/reports/daily-summary",
          { params }
        ),
        apiClient.get<{ success: boolean; data: GateRow[] }>(
          "/api/reports/gate-wise",
          { params }
        ),
        apiClient.get<{ success: boolean; data: ExceptionRow[] }>(
          "/api/reports/exceptions",
          { params }
        ),
      ]);
      setDaily(dRes.data.data);
      setGates(gRes.data.data);
      setExceptions(eRes.data.data);
    } catch {
      setError("Failed to load compliance reports.");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadFile = async (path: string, filename: string, includeDates = true) => {
    setError(null);
    try {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      const base = (apiClient.defaults.baseURL || "http://localhost:5000").replace(
        /\/+$/,
        ""
      );
      const qs = new URLSearchParams();
      if (includeDates && fromDate) qs.set("fromDate", fromDate);
      if (includeDates && toDate) qs.set("toDate", toDate);
      const url = `${base}${path}${qs.toString() ? `?${qs.toString()}` : ""}`;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || `Export failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const runSearch = async () => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    try {
      const { data } = await apiClient.get<{
        success: boolean;
        data: SearchResults;
      }>("/api/dashboard/search", { params: { q: searchQuery.trim() } });
      setSearchResults(data.data);
    } catch {
      setError("Search failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {t("rep.title")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Daily safety summaries, gate-wise compliance metrics, exception-level
            evidence drill-down, and auditable PDF / CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {canExport && (
            <>
              <button
                type="button"
                onClick={() =>
                  void downloadFile("/api/reports/export/csv", "compliance-report.csv")
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  void downloadFile("/api/reports/summary/pdf", "compliance-summary.pdf")
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <FileText className="h-3.5 w-3.5" />
                Export PDF Summary
              </button>
            </>
          )}
        </div>
      </div>

      {/* Global Search */}
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void runSearch()}
            placeholder="Search train number, gate number, station, Master PN, Gate PN..."
            className="flex-1 text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void runSearch()}
            className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white"
          >
            Search
          </button>
          {searchResults && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSearchResults(null);
              }}
              className="text-xs text-slate-500 hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        {searchResults && (
          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-3 text-xs">
            <div>
              <div className="mb-1 font-semibold text-slate-700">
                Recordings ({searchResults.recordings.length})
              </div>
              {searchResults.recordings.length === 0 ? (
                <div className="text-slate-400">No matches</div>
              ) : (
                <ul className="space-y-1">
                  {searchResults.recordings.map((r) => (
                    <li key={r._id}>
                      <Link
                        to={`/recordings/${r._id}`}
                        className="text-sky-700 hover:underline"
                      >
                        {r.title} {r.gateNumber ? `(Gate ${r.gateNumber})` : ""}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 font-semibold text-slate-700">
                Transactions ({searchResults.transactions.length})
              </div>
              {searchResults.transactions.length === 0 ? (
                <div className="text-slate-400">No matches</div>
              ) : (
                <ul className="space-y-1">
                  {searchResults.transactions.map((t) => (
                    <li key={t._id}>
                      <Link
                        to={`/recordings/${t.recordingId}`}
                        className="font-mono text-sky-700 hover:underline"
                      >
                        {t.transactionId} — T:{t.primaryTrainNumber || "?"} / G:
                        {t.gateNumber || "?"} {t.direction || ""}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 font-semibold text-slate-700">
                PN / Event Matches ({searchResults.events.length})
              </div>
              {searchResults.events.length === 0 ? (
                <div className="text-slate-400">No matches</div>
              ) : (
                <ul className="space-y-1">
                  {searchResults.events.map((ev) => (
                    <li key={ev._id}>
                      <Link
                        to={`/recordings/${ev.recordingId}`}
                        className="text-sky-700 hover:underline"
                      >
                        {ev.eventType}
                      </Link>
                      <div className="truncate text-slate-500">
                        {ev.evidenceText}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Daily Summary Table */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Daily Safety Summary
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">{t("rep.col.date")}</th>
                <th className="px-4 py-2.5">{t("rep.col.gates")}</th>
                <th className="px-4 py-2.5">{t("rep.col.recordings")}</th>
                <th className="px-4 py-2.5">{t("rep.col.transactions")}</th>
                <th className="px-4 py-2.5">{t("rep.col.compliant")}</th>
                <th className="px-4 py-2.5">{t("rep.col.protocolDev")}</th>
                <th className="px-4 py-2.5">{t("rep.col.timingDev")}</th>
                <th className="px-4 py-2.5">{t("rep.col.pnDev")}</th>
                <th className="px-4 py-2.5">{t("rep.col.seqDev")}</th>
                <th className="px-4 py-2.5">{t("rep.col.manualReviews")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : daily.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    No daily summary rows yet.
                  </td>
                </tr>
              ) : (
                daily.map((d) => (
                  <tr key={d.date}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                      {d.date}
                    </td>
                    <td className="px-4 py-2.5">{d.gatesMonitored}</td>
                    <td className="px-4 py-2.5">{d.conversationsAnalysed}</td>
                    <td className="px-4 py-2.5">{d.totalTransactions}</td>
                    <td className="px-4 py-2.5 font-medium text-emerald-700">{d.compliant}</td>
                    <td className="px-4 py-2.5 font-medium text-red-700">{d.protocolDeviations}</td>
                    <td className="px-4 py-2.5">{d.timingDeviations}</td>
                    <td className="px-4 py-2.5">{d.pnDeviations}</td>
                    <td className="px-4 py-2.5">{d.sequenceDeviations}</td>
                    <td className="px-4 py-2.5 font-medium text-amber-700">{d.manualReviews}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Gate-Wise Table */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Gate-Wise Compliance View
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">{t("rep.col.station")}</th>
                <th className="px-4 py-2.5">{t("rep.col.lcGate")}</th>
                <th className="px-4 py-2.5">{t("rep.col.transactions")}</th>
                <th className="px-4 py-2.5">{t("rep.col.compliant")}</th>
                <th className="px-4 py-2.5">{t("rep.col.potentialDev")}</th>
                <th className="px-4 py-2.5">{t("rep.col.reviewReq")}</th>
                <th className="px-4 py-2.5">{t("rep.col.notEval")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No gate-wise data available yet.
                  </td>
                </tr>
              ) : (
                gates.map((g) => (
                  <tr key={`${g.station}-${g.gateNumber}`}>
                    <td className="px-4 py-2.5">{g.station}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold">{g.gateNumber}</td>
                    <td className="px-4 py-2.5">{g.totalTransactions}</td>
                    <td className="px-4 py-2.5 font-medium text-emerald-700">{g.compliant}</td>
                    <td className="px-4 py-2.5 font-medium text-red-700">{g.potentialDeviations}</td>
                    <td className="px-4 py-2.5 font-medium text-amber-700">{g.reviewRequired}</td>
                    <td className="px-4 py-2.5 text-slate-500">{g.notEvaluated}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Exception-Level Evidence Drill-Down */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Transaction &amp; Exception Evidence Drill-Down
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5">{t("rep.col.txGateTrain")}</th>
                <th className="px-3 py-2.5">{t("rep.col.scenarioType")}</th>
                <th className="px-3 py-2.5">{t("rep.col.pn")}</th>
                <th className="px-3 py-2.5">{t("rep.col.interval")}</th>
                <th className="px-3 py-2.5">{t("rep.col.ruleEvidence")}</th>
                <th className="px-3 py-2.5">{t("rep.col.status")}</th>
                <th className="px-3 py-2.5">{t("rep.col.excerpt")}</th>
                <th className="px-3 py-2.5 text-right">{t("rep.col.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exceptions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No transaction evidence rows available yet.
                  </td>
                </tr>
              ) : (
                exceptions.map((row) => (
                  <tr key={row.transactionObjectId} className="align-top hover:bg-slate-50">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">
                        {row.transactionId}
                      </div>
                      <div className="text-slate-600">
                        G:{row.gateNumber} · T:{row.trainNumber} ({row.direction})
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Assoc: {row.transactionAssociationStatus}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{row.scenarioName}</div>
                      <div className="max-w-[160px] truncate text-[10px] text-slate-500" title={row.communicationType}>
                        {row.communicationType}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                      <div>M: {row.masterPN}</div>
                      <div>G: {row.gatePN}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div>
                        Obs:{" "}
                        {row.observedIntervalSeconds != null
                          ? `${row.observedIntervalSeconds}s`
                          : "—"}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Exp: {row.expectedInterval}
                      </div>
                      {row.instructionTime != null && row.confirmationTime != null && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          {row.instructionTime.toFixed(1)}s → {row.confirmationTime.toFixed(1)}s
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-[11px]">{row.ruleInvolved}</div>
                      <div className="text-[10px] text-slate-500">
                        Evidence: {row.evidenceStatus}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <StatusBadge
                        variant={
                          row.complianceStatus === "COMPLIANT"
                            ? "compliant"
                            : row.complianceStatus === "POTENTIAL_DEVIATION"
                              ? "deviation"
                              : "review"
                        }
                        label={row.complianceStatus}
                      />
                    </td>
                    <td className="max-w-[220px] px-3 py-2.5 text-[11px] text-slate-600">
                      <div className="line-clamp-3" title={row.transcriptExcerpt}>
                        {row.transcriptExcerpt}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <Link
                        to={`/recordings/${row.recordingId}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        title="Open recording & audio evidence"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Audio
                      </Link>
                      {canExport && (
                        <button
                          type="button"
                          onClick={() =>
                            void downloadFile(
                              `/api/reports/transactions/${row.transactionObjectId}/pdf`,
                              `compliance-${row.transactionId}.pdf`,
                              false
                            )
                          }
                          className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                          title="Download transaction PDF report"
                        >
                          <FileText className="h-3 w-3" />
                          PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
