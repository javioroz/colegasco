import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { accentVars } from "../color";
import type { AppDef } from "./registry";

const AppCtx = createContext<AppDef>(null!);
export const useApp = () => useContext(AppCtx);

/** Resuelve la app activa y aplica su color de acento a todo lo que cuelga de ella. */
export default function AppTheme({ app, children }: { app: AppDef; children: ReactNode }) {
  return (
    <AppCtx.Provider value={app}>
      <div className="app-theme" style={accentVars(app.color) as CSSProperties}>{children}</div>
    </AppCtx.Provider>
  );
}
