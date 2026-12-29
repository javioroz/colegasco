import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getSession, setSession, type Session } from "./api";
import { clearLocalData } from "./db";
import { forgetPush, refreshPush } from "./push";

interface AuthCtx {
  session: Session | null;
  signIn: (s: Session) => void;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSess] = useState<Session | null>(getSession);

  const signIn = useCallback((s: Session) => { setSession(s); setSess(s); }, []);
  const signOut = useCallback(async () => {
    await api.logout().catch(() => {}); // si no hay red, igualmente cerramos localmente
    setSession(null);
    await forgetPush(); // aunque el logout no haya llegado al servidor, este dispositivo deja de recibir avisos
    await clearLocalData();
    setSess(null);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => { setSession(null); void forgetPush(); void clearLocalData(); setSess(null); };
    window.addEventListener("colegasco:unauthorized", onUnauthorized);
    return () => window.removeEventListener("colegasco:unauthorized", onUnauthorized);
  }, []);

  useEffect(() => { if (session) void refreshPush(); }, [session]);

  return <Ctx.Provider value={{ session, signIn, signOut }}>{children}</Ctx.Provider>;
}
