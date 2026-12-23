import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Bell,
  ClipboardCheck,
  FileBarChart2,
  GitBranch,
  Languages,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Mic,
  Scale,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { StationSetupModal } from "../components/StationSetupModal";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { apiClient } from "../services/api";

const NAV_ITEMS = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard, end: true },
  { to: "/recordings", labelKey: "nav.recordings", icon: Mic },
  { to: "/transactions", labelKey: "nav.transactions", icon: GitBranch },
  { to: "/rules", labelKey: "nav.rules", icon: Scale },
  { to: "/reports", labelKey: "nav.reports", icon: FileBarChart2 },
  { to: "/review-queue", labelKey: "nav.reviewQueue", icon: ClipboardCheck },
  { to: "/settings", labelKey: "nav.settings", icon: Settings },
];

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  isRead: boolean;
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { lang, toggleLanguage, t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const needsStationSetup = Boolean(user && !user.stationName && !user.stationCode);

  useEffect(() => {
    apiClient
      .get<{
        success: boolean;
        data: { items: NotificationItem[]; unreadCount: number };
      }>("/api/notifications")
      .then((res) => {
        setNotifications(res.data.data.items);
        setUnreadCount(res.data.data.unreadCount);
      })
      .catch(() => {});
  }, [notifOpen]);

  const markAllRead = async () => {
    await apiClient.post("/api/notifications/read-all").catch(() => {});
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-white">
                {t("brand.short")}
              </div>
              <div className="text-[11px] text-slate-400">
                {t("brand.sub")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-slate-800 text-white"
                    : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{t(labelKey)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs text-slate-400">
          {t("brand.disclaimer")}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                {t("brand.title")}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {t("brand.subtitle")}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Switch language (English / Hindi)"
              aria-label="Switch language"
            >
              <Languages className="h-3.5 w-3.5 text-sky-600" />
              <span>{lang === "en" ? "हिन्दी" : "English"}</span>
            </button>

            {user && (user.stationName || user.stationCode) && (
              <button
                type="button"
                onClick={() => setStationModalOpen(true)}
                className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 md:inline-flex"
                title={t("header.changeStation")}
              >
                <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  {user.stationName || user.stationCode}
                  {user.stationName && user.stationCode ? ` (${user.stationCode})` : ""}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 z-50 w-80 rounded-lg border border-slate-200 bg-white shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-xs font-semibold">
                  <span>{t("header.notifications")}</span>
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    className="text-sky-700 hover:underline"
                  >
                    {t("header.markAllRead")}
                  </button>
                </div>
                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs">
                  {notifications.length === 0 ? (
                    <li className="px-3 py-4 text-center text-slate-500">
                      {t("header.noNotifications")}
                    </li>
                  ) : (
                    notifications.map((n) => (
                      <li
                        key={n._id}
                        className={`px-3 py-2.5 ${n.isRead ? "bg-white" : "bg-sky-50/60"}`}
                      >
                        <div className="font-semibold text-slate-800">{n.title}</div>
                        <div className="text-slate-600">{n.message}</div>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}

            {user && (
              <div className="hidden items-center gap-2 text-right sm:flex">
                <div>
                  <div className="text-xs font-medium text-slate-900">
                    {user.name}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-500">
                    {user.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      <StationSetupModal
        open={needsStationSetup || stationModalOpen}
        required={needsStationSetup}
        onClose={() => setStationModalOpen(false)}
      />
    </div>
  );
}
