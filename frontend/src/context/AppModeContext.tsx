import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

export type AppMode = "commuter" | "ops";

export interface AppModeContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  isOps: boolean;
  isCommuter: boolean;
}

const AppModeContext = createContext<AppModeContextValue | null>(null);

export interface AppModeProviderProps {
  children: ReactNode;
  defaultMode?: AppMode;
}

export function AppModeProvider({ children, defaultMode = "commuter" }: AppModeProviderProps) {
  const [mode, setMode] = useState<AppMode>(defaultMode);

  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = mode;
    }
  }, [mode]);

  const value = useMemo<AppModeContextValue>(
    () => ({
      mode,
      setMode,
      isOps: mode === "ops",
      isCommuter: mode === "commuter",
    }),
    [mode],
  );

  return <AppModeContext.Provider value={value}>{children}</AppModeContext.Provider>;
}

export function useAppMode(): AppModeContextValue {
  const ctx = useContext(AppModeContext);
  if (!ctx) {
    throw new Error("useAppMode must be used within an AppModeProvider.");
  }
  return ctx;
}
