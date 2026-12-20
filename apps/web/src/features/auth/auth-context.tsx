import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { fetchSession, logoutRequest, type SessionUser } from "./auth-client";
import { reportRepository } from "../../shared/db";
import { onUnauthorized } from "../../shared/unauthorized";

interface AuthValue {
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef<SessionUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const endSession = useCallback(async () => {
    if (userRef.current) {
      userRef.current = null;
      // Los reportes guardados pertenecen al usuario que pierde la sesión.
      await reportRepository.clear().catch(() => undefined);
    }
    setUser(null);
  }, []);

  // Un 401 ya terminó la sesión: limpiar los datos locales sin otro logout.
  useEffect(() => onUnauthorized(() => void endSession()), [endSession]);

  const refresh = useCallback(async () => {
    const session = await fetchSession();
    setUser(session);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSession()
      .then((session) => {
        if (active) setUser(session);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest().catch(() => undefined);
    await endSession();
  }, [endSession]);

  const value = useMemo<AuthValue>(
    () => ({ user, loading, refresh, logout }),
    [user, loading, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth debe usarse dentro de AuthProvider");
  }
  return value;
}
