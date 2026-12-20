import React from "react";

interface ErrorState {
  hasError: boolean;
  message: string;
  stack?: string;
  componentStack?: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorState
> {
  state: ErrorState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): ErrorState {
    return {
      hasError: true,
      message: error?.message || String(error) || "Unknown render error",
      stack: error?.stack,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[AppErrorBoundary] Render error:", error, info.componentStack);
    this.setState({
      hasError: true,
      message: error?.message || String(error),
      stack: error?.stack,
      componentStack: info.componentStack ?? undefined,
    });
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="min-h-dvh w-full bg-[#F4F8FA] p-4 text-[#102F46] sm:p-8"
      >
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-300 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
            Application Error
          </p>
          <h1 className="mt-1 text-lg font-bold text-[#102F46]">
            {this.state.message || "Something went wrong while rendering."}
          </h1>
          {import.meta.env.DEV && this.state.componentStack ? (
            <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-rose-200">
              {this.state.componentStack}
            </pre>
          ) : null}
          {import.meta.env.DEV && this.state.stack ? (
            <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {this.state.stack}
            </pre>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#00658C] px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}

