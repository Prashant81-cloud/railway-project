import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { RefreshCw } from "lucide-react";
import { StatusBadge } from "../components/StatusBadge";
import { useLanguage } from "../context/LanguageContext";
import { listAllTransactions } from "../services/transactionService";
import type { TransactionRecord } from "../types/transaction";

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

export function TransactionsPage() {
  const { t } = useLanguage();
  const [items, setItems] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listAllTransactions();
      setItems(data);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)?.message;
        setError(message || "Failed to load transactions.");
      } else {
        setError("Failed to load transactions.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t("tx.title")}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {t("tx.subtitle")}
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
                <th className="px-4 py-3">{t("tx.col.id")}</th>
                <th className="px-4 py-3">{t("tx.col.recording")}</th>
                <th className="px-4 py-3">{t("tx.col.train")}</th>
                <th className="px-4 py-3">{t("tx.col.gate")}</th>
                <th className="px-4 py-3">{t("tx.col.direction")}</th>
                <th className="px-4 py-3">{t("tx.col.timeRange")}</th>
                <th className="px-4 py-3">{t("tx.col.events")}</th>
                <th className="px-4 py-3">{t("tx.col.status")}</th>
                <th className="px-4 py-3">{t("tx.col.review")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    {t("tx.loading")}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    {t("tx.empty")}
                  </td>
                </tr>
              ) : (
                items.map((tx) => {
                  const recId =
                    typeof tx.recordingId === "string"
                      ? tx.recordingId
                      : tx.recordingId._id;
                  const recTitle =
                    typeof tx.recordingId === "string"
                      ? tx.recordingId
                      : tx.recordingId.title;
                  const variant =
                    tx.transactionStatus === "RECONSTRUCTED"
                      ? "compliant"
                      : tx.transactionStatus === "AMBIGUOUS"
                        ? "deviation"
                        : "review";

                  return (
                    <tr key={tx._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                        <Link
                          to={`/recordings/${recId}`}
                          className="hover:underline"
                        >
                          {tx.transactionId}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <Link
                          to={`/recordings/${recId}`}
                          className="hover:underline"
                        >
                          {recTitle}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {tx.primaryTrainNumber || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {tx.gateNumber || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {tx.direction || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {formatTs(tx.startTime)} – {formatTs(tx.endTime)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {tx.eventIds.length}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={variant}
                          label={tx.transactionStatus}
                        />
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-600">
                        {tx.reviewStatus}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
