import { useCallback, useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Shield, UserPlus } from "lucide-react";
import { useAuth, type UserRole } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { apiClient } from "../services/api";
import { formatDateTime } from "../utils/format";

interface AuditEntry {
  _id: string;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  result: string;
  reason?: string | null;
  createdAt: string;
}

interface UserItem {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string | null;
}

export function SettingsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const isAdmin = user?.role === "ADMIN";

  const [tab, setTab] = useState<"audit" | "users" | "rbac">("rbac");
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("REVIEWER");

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setError(null);
    try {
      const [aRes, uRes] = await Promise.all([
        apiClient.get<{ success: boolean; data: { items: AuditEntry[] } }>(
          "/api/audit-logs?limit=50"
        ),
        apiClient.get<{ success: boolean; data: UserItem[] }>("/api/auth/users"),
      ]);
      setAuditLogs(aRes.data.data.items);
      setUsers(uRes.data.data);
    } catch {
      setError("Failed to load administrative data.");
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) void loadAdminData();
  }, [isAdmin, loadAdminData]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiClient.post("/api/auth/users", {
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      setFeedback(`Created user ${newEmail} (${newRole}).`);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      await loadAdminData();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? (err.response?.data as { message?: string } | undefined)?.message ||
              "Failed to create user."
          : "Failed to create user."
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">
          {t("set.title")}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {t("set.signedInAs")} <strong>{user?.email}</strong> ({user?.role}).
        </p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("rbac")}
          className={`px-4 py-2 text-sm font-medium border-b-2 ${
            tab === "rbac"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-slate-500"
          }`}
        >
          {t("set.tab.rbac")}
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`px-4 py-2 text-sm font-medium border-b-2 ${
                tab === "users"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500"
              }`}
            >
              Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("audit")}
              className={`px-4 py-2 text-sm font-medium border-b-2 ${
                tab === "audit"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500"
              }`}
            >
              Audit Logs ({auditLogs.length})
            </button>
          </>
        )}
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

      {tab === "rbac" && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-sm">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Shield className="h-4 w-4 text-slate-600" />
            <span>Server-Enforced Role Permissions</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-700">
            <li><strong>ADMIN:</strong> Full access — manage users, delete recordings, create/update railway rules, view immutable audit logs, run pipeline, review, export PDF/CSV.</li>
            <li><strong>REVIEWER:</strong> Upload &amp; process recordings, correct events/roles/transactions/classifications, evaluate compliance, approve/reject review queue items, export PDF/CSV.</li>
            <li><strong>VIEWER:</strong> Read-only access to authorised recordings, transactions, dashboards, and reports. Cannot modify data, rules, or export restricted reports.</li>
          </ul>
        </section>
      )}

      {tab === "users" && isAdmin && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-3"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <UserPlus className="h-4 w-4" />
              Create User Account
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-sm">
              <input
                type="text"
                required
                placeholder="Full name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="rounded border border-slate-300 px-3 py-1.5"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="rounded border border-slate-300 px-3 py-1.5"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="rounded border border-slate-300 px-3 py-1.5"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5"
              >
                <option value="ADMIN">ADMIN</option>
                <option value="REVIEWER">REVIEWER</option>
                <option value="VIEWER">VIEWER</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white"
            >
              Create Account
            </button>
          </form>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">{t("set.col.name")}</th>
                  <th className="px-4 py-2.5">{t("set.col.email")}</th>
                  <th className="px-4 py-2.5">{t("set.col.role")}</th>
                  <th className="px-4 py-2.5">{t("set.col.lastLogin")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u._id}>
                    <td className="px-4 py-2.5 font-medium">{u.name}</td>
                    <td className="px-4 py-2.5">{u.email}</td>
                    <td className="px-4 py-2.5 font-mono">{u.role}</td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {tab === "audit" && isAdmin && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">{t("set.col.timestamp")}</th>
                  <th className="px-4 py-2.5">{t("set.col.actor")}</th>
                  <th className="px-4 py-2.5">{t("set.col.action")}</th>
                  <th className="px-4 py-2.5">{t("set.col.entity")}</th>
                  <th className="px-4 py-2.5">{t("set.col.result")}</th>
                  <th className="px-4 py-2.5">{t("set.col.reason")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log._id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      {log.actorEmail || "—"} ({log.actorRole || "—"})
                    </td>
                    <td className="px-4 py-2.5 font-mono font-medium">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5">
                      {log.entityType} {log.entityId ? `#${log.entityId.slice(-6)}` : ""}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{log.result}</td>
                    <td className="px-4 py-2.5 text-slate-600">{log.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
