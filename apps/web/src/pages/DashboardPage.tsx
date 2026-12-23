import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Cpu, Database, RefreshCw, Server } from "lucide-react";
import { StatusBadge } from "../components/StatusBadge";
import { useLanguage } from "../context/LanguageContext";
import { apiClient } from "../services/api";
import {
  checkAiHealth,
  checkApiHealth,
  checkDbHealth,
} from "../services/healthService";
import type { ServiceCheckState } from "../types/health";

interface DashboardStats {
  totals: {
    recordings: number;
    processedRecordings: number;
    awaitingProcessing: number;
    failedRecordings: number;
    transactions: number;
    classifiedTransactions: number;
    awaitingReview: number;
    compliant: number;
    potentialDeviations: number;
    reviewRequired: number;
    insufficientEvidence: number;
    notEvaluated: number;
  };
  charts: {
    recordingProcessing: Array<{ status: string; count: number }>;
    scenarioDistribution: Array<{ scenarioId: string; name: string; count: number }>;
    complianceDistribution: Array<{ status: string; count: number }>;
    reviewQueue: Array<{ label: string; count: number }>;
  };
}

const COMPLIANCE_COLORS: Record<string, string> = {
  COMPLIANT: "#059669",
  POTENTIAL_DEVIATION: "#dc2626",
  REVIEW_REQUIRED: "#d97706",
  INSUFFICIENT_EVIDENCE: "#64748b",
  NOT_EVALUATED: "#94a3b8",
};

const INITIAL_HEALTH: ServiceCheckState = {
  status: "loading",
  message: "Checking...",
};

export function DashboardPage() {
  const { t } = useLanguage();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [apiState, setApiState] = useState<ServiceCheckState>(INITIAL_HEALTH);
  const [dbState, setDbState] = useState<ServiceCheckState>(INITIAL_HEALTH);
  const [aiState, setAiState] = useState<ServiceCheckState>(INITIAL_HEALTH);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const params: Record<string, string> = {};
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;

    const [api, db, ai, dashRes] = await Promise.all([
      checkApiHealth(),
      checkDbHealth(),
      checkAiHealth(),
      apiClient
        .get<{ success: boolean; data: DashboardStats }>("/api/dashboard/stats", {
          params,
        })
        .catch(() => null),
    ]);

    setApiState(api);
    setDbState(db);
    setAiState(ai);
    if (dashRes?.data?.data) setStats(dashRes.data.data);
    setLoading(false);
  }, [fromDate, toDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const kpis = stats
    ? [
        { label: t("dash.kpi.totalRecordings"), value: stats.totals.recordings },
        { label: t("dash.kpi.processedRecordings"), value: stats.totals.processedRecordings },
        { label: t("dash.kpi.awaitingProcessing"), value: stats.totals.awaitingProcessing },
        { label: t("dash.kpi.failedRecordings"), value: stats.totals.failedRecordings },
        { label: t("dash.kpi.reconstructedTx"), value: stats.totals.transactions },
        { label: t("dash.kpi.classifiedTx"), value: stats.totals.classifiedTransactions },
        { label: t("dash.kpi.awaitingReview"), value: stats.totals.awaitingReview },
        { label: t("dash.kpi.compliant"), value: stats.totals.compliant },
        { label: t("dash.kpi.potentialDeviations"), value: stats.totals.potentialDeviations },
        { label: t("dash.kpi.insufficientEvidence"), value: stats.totals.insufficientEvidence },
        { label: t("dash.kpi.notEvaluated"), value: stats.totals.notEvaluated },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t("dash.title")}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {t("dash.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="From date"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="To date"
          />
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("dash.refresh")}
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      {stats && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {kpis.map((k) => (
            <div
              key={k.label}
              className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <div className="text-[11px] font-medium text-slate-500">
                {k.label}
              </div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">
                {k.value}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Charts Grid */}
      {stats && (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              {t("dash.chart.recordingOverview")}
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.charts.recordingProcessing}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0f172a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              {t("dash.chart.scenarioDist")}
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.charts.scenarioDistribution}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={140}
                    tick={{ fontSize: 10 }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0284c7" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              {t("dash.chart.complianceDist")}
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.charts.complianceDistribution}
                    dataKey="count"
                    nameKey="status"
                    cx="50%"
                    cy="50%"
                    outerRadius={78}
                    label
                  >
                    {stats.charts.complianceDistribution.map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={COMPLIANCE_COLORS[entry.status] || "#94a3b8"}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              {t("dash.chart.reviewQueue")}
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.charts.reviewQueue}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* System Health Strip */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          { label: t("dash.health.api"), state: apiState, icon: Server },
          { label: t("dash.health.db"), state: dbState, icon: Database },
          { label: t("dash.health.ai"), state: aiState, icon: Cpu },
        ].map(({ label, state, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-xs"
          >
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <Icon className="h-4 w-4 text-slate-500" />
              <span>{label}</span>
            </div>
            <StatusBadge
              variant={
                state.status === "loading"
                  ? "loading"
                  : state.status === "healthy"
                    ? "compliant"
                    : "deviation"
              }
              label={
                state.status === "loading"
                  ? t("dash.health.checking")
                  : state.status === "healthy"
                    ? t("dash.health.connected")
                    : t("dash.health.unavailable")
              }
            />
          </div>
        ))}
      </section>
    </div>
  );
}
