import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiClient, TOKEN_STORAGE_KEY } from "../services/api";

export type UserRole = "ADMIN" | "REVIEWER" | "VIEWER";

export interface StationProfileInput {
  stationName: string;
  stationCode: string;
  railwayZone: string;
  railwayDivision: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  stationName?: string | null;
  stationCode?: string | null;
  railwayZone?: string | null;
  railwayDivision?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateStation: (profile: StationProfileInput) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadCurrentUser = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await apiClient.get<{ success: boolean; data: AuthUser }>(
        "/api/auth/me"
      );
      setUser(data.data);
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCurrentUser();
    const onUnauthorized = () => setUser(null);
    window.addEventListener("rcm:unauthorized", onUnauthorized);
    return () => window.removeEventListener("rcm:unauthorized", onUnauthorized);
  }, [loadCurrentUser]);

  const login = async (email: string, password: string) => {
    const { data } = await apiClient.post<{
      success: boolean;
      data: { token: string; user: AuthUser };
    }>("/api/auth/login", { email, password });
    localStorage.setItem(TOKEN_STORAGE_KEY, data.data.token);
    setUser(data.data.user);
  };

  const logout = async () => {
    try {
      await apiClient.post("/api/auth/logout");
    } catch {
      // Ignore network errors during logout
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
  };

  const updateStation = async (profile: StationProfileInput) => {
    const { data } = await apiClient.patch<{
      success: boolean;
      data: AuthUser;
    }>("/api/auth/me/station", profile);
    setUser(data.data);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateStation }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
