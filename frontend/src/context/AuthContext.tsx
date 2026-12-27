import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/services/api";
import type { AuthUser } from "@/types";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("policypilot_token"));
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem("policypilot_user");
      return saved ? (JSON.parse(saved) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(Boolean(token));

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get<{ success: boolean; user: AuthUser }>("/auth/me")
      .then((res) => {
        setUser(res.data.user);
        localStorage.setItem("policypilot_user", JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem("policypilot_token");
        localStorage.removeItem("policypilot_user");
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function login(email: string, password: string) {
    const res = await api.post<{ success: boolean; token: string; user: AuthUser }>("/auth/login", {
      email,
      password,
    });
    localStorage.setItem("policypilot_token", res.data.token);
    localStorage.setItem("policypilot_user", JSON.stringify(res.data.user));
    setToken(res.data.token);
    setUser(res.data.user);
  }

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch {
      // ignore logout network errors
    } finally {
      localStorage.removeItem("policypilot_token");
      localStorage.removeItem("policypilot_user");
      setToken(null);
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
