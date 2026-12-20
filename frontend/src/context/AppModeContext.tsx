import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from "react";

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

export function AppModeProvider({ children }: AppModeProviderProps) {
  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = "commuter";
    }
  }, []);

  const value = useMemo<AppModeContextValue>(
    () => ({
      mode: "commuter",
      setMode: () => {},
      isOps: false,
      isCommuter: true,
    }),
    [],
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
