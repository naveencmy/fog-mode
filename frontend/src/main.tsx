import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppErrorBoundary } from "./components/shell/AppErrorBoundary";
import { initNativeShell } from "./lib/nativeBridge";
import "./index.css";

void initNativeShell();

if (typeof window !== "undefined") {
  window.addEventListener("error", (event) => {
    console.error(
      "[Global window.onerror]",
      event.message,
      event.filename,
      event.lineno,
      event.colno,
      event.error,
    );
  });
  window.addEventListener("unhandledrejection", (event) => {
    console.error("[Global unhandledrejection]", event.reason);
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
