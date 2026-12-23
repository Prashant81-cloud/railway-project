import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import {
  createRailwayRule,
  listRailwayRules,
} from "../services/complianceService";
import { listScenarioDefinitions } from "../services/scenarioService";
import type { RailwayRuleRecord } from "../types/compliance";
import type { ScenarioDefinition, ScenarioId } from "../types/scenario";

export function RailwayRulesPage() {
  const { t } = useLanguage();
  const [rules, setRules] = useState<RailwayRuleRecord[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [ruleId, setRuleId] = useState("");
  const [ruleName, setRuleName] = useState("");
  const [scenarioId, setScenarioId] = useState<ScenarioId>(
    "NORMAL_CLOSURE_NORMALLY_OPEN"
  );
  const [sourceDocument, setSourceDocument] = useState("");
  const [sourceSection, setSourceSection] = useState("");
  const [requiredEventType, setRequiredEventType] = useState(
    "GATE_CLOSED_CONFIRMATION"
  );
  const [enabled, setEnabled] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, s] = await Promise.all([
        listRailwayRules(),
        listScenarioDefinitions(),
      ]);
      setRules(r);
      setScenarios(s);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          (err.response?.data as { message?: string } | undefined)?.message ||
            "Failed to load railway rules."
        );
      } else {
        setError("Failed to load railway rules.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const created = await createRailwayRule({
        ruleId,
        ruleName,
        scenarioId,
        sourceDocument,
        sourceSection: sourceSection || undefined,
        verificationStatus: "PROVISIONAL",
        enabled,
        requiredEvents: requiredEventType
          ? [{ eventType: requiredEventType }]
          : [],
      });
      setFeedback(
        `Created ${created.ruleId} v${created.version} as PROVISIONAL (cannot emit definitive verdicts until verified).`
      );
      setRuleId("");
      setRuleName("");
      setSourceDocument("");
      setSourceSection("");
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          (err.response?.data as { message?: string } | undefined)?.message ||
            "Failed to create rule."
        );
      } else {
        setError("Failed to create rule.");
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t("rules.title")}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {t("rules.subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          {t("dash.refresh")}
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <strong>Governance Notice:</strong> Promoting rules from{" "}
          <code>PROVISIONAL</code> to <code>VERIFIED</code> is restricted to
          authorised verification roles (RBAC workflow pending implementation).
          Provisional rules never produce definitive <code>COMPLIANT</code> or{" "}
          <code>POTENTIAL_DEVIATION</code> verdicts.
        </span>
      </div>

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

      {/* Create Provisional Rule Form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900">
          Create Provisional Rule Draft
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
          <input
            type="text"
            required
            placeholder="Rule ID (e.g. GSR-LC-01)"
            value={ruleId}
            onChange={(e) => setRuleId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2"
          />
          <input
            type="text"
            required
            placeholder="Rule Name"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2"
          />
          <select
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value as ScenarioId)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            {scenarios.map((s) => (
              <option key={s.scenarioId} value={s.scenarioId}>
                {s.scenarioName}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Source Document (e.g. G&SR / SWR)"
            value={sourceDocument}
            onChange={(e) => setSourceDocument(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2"
          />
          <input
            type="text"
            placeholder="Section / Rule No. (optional)"
            value={sourceSection}
            onChange={(e) => setSourceSection(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2"
          />
          <select
            value={requiredEventType}
            onChange={(e) => setRequiredEventType(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            <option value="GATE_CLOSURE_INSTRUCTION">Require: GATE_CLOSURE_INSTRUCTION</option>
            <option value="GATE_CLOSED_CONFIRMATION">Require: GATE_CLOSED_CONFIRMATION</option>
            <option value="GATE_OPENING_PERMISSION">Require: GATE_OPENING_PERMISSION</option>
            <option value="TRAIN_CANCELLATION_STATEMENT">Require: TRAIN_CANCELLATION_STATEMENT</option>
            <option value="PREVIOUS_TRAIN_NOT_PASSED_STATEMENT">Require: PREVIOUS_TRAIN_NOT_PASSED_STATEMENT</option>
            <option value="GATE_RE_CLOSURE_INSTRUCTION">Require: GATE_RE_CLOSURE_INSTRUCTION</option>
            <option value="">No required event check</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Enable provisional draft for evaluation (will still output REVIEW_REQUIRED only)
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add Provisional Rule
          </button>
        </div>
      </form>

      {/* Rules Table */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Rule ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Scenario</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading railway rules...
                  </td>
                </tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No railway rules configured yet. Official verified rules must
                    be imported from approved G&amp;SR / SWR documentation.
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <Fragment key={r._id}>
                  <tr
                    className="cursor-pointer hover:bg-slate-50"
                    onClick={() => setExpanded(expanded === r._id ? null : r._id)}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                      {r.ruleId} v{r.version}
                    </td>
                    <td className="px-4 py-3 text-slate-900">{r.ruleName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {r.scenarioId}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.sourceDocument}
                      {r.sourceSection ? ` (${r.sourceSection})` : ""}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          r.verificationStatus === "VERIFIED"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.verificationStatus === "PROVISIONAL"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r.verificationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.enabled ? "Yes" : "No"}
                    </td>
                  </tr>
                  {expanded === r._id && (
                    <tr className="bg-slate-50">
                      <td colSpan={6} className="px-4 py-4 text-xs text-slate-700 space-y-2">
                        <div>
                          <strong>Source:</strong> {r.sourceDocument}
                          {r.sourceVersion ? ` — ${r.sourceVersion}` : ""}
                          {r.sourceSection ? ` — ${r.sourceSection}` : ""}
                          {r.sourcePage ? ` — p. ${r.sourcePage}` : ""}
                        </div>
                        {r.sourceAuthority && (
                          <div><strong>Authority:</strong> {r.sourceAuthority}</div>
                        )}
                        {r.sourceUrl && (
                          <div>
                            <strong>Document:</strong>{" "}
                            <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                              {r.sourceUrl}
                            </a>
                          </div>
                        )}
                        {r.sourceExcerpt && (
                          <blockquote className="whitespace-pre-wrap rounded border-l-4 border-slate-300 bg-white p-3 text-slate-700">
                            {r.sourceExcerpt}
                          </blockquote>
                        )}
                        {r.verificationNotes && (
                          <div className="whitespace-pre-wrap rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">
                            <strong>Verification notes:</strong> {r.verificationNotes}
                          </div>
                        )}
                        {r.verifiedBy && (
                          <div className="text-emerald-800">
                            <strong>Verified by:</strong> {r.verifiedBy} ({r.verifiedAt})
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
