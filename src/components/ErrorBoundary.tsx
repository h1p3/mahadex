import { Component, type ErrorInfo, type ReactNode } from "react";
import i18n from "../i18n";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto max-w-xl px-4 py-20">
          <div className="relative overflow-hidden rounded-2xl border border-red-800/50 bg-gradient-to-b from-red-900/20 to-gray-950/50 p-10 text-center">
            <div className="pointer-events-none absolute -inset-px opacity-30">
              <div className="absolute -left-20 -top-20 h-40 w-40 rounded-full bg-red-500/10 blur-3xl" />
            </div>
            <div className="relative">
              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-red-500/10 border border-red-500/20">
                <svg className="h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
              </div>
              <h1 className="mb-2 text-2xl font-bold text-white">{i18n.t("errorBoundary.title")}</h1>
              <p className="mb-6 text-sm text-gray-400 max-w-xs mx-auto">
                {this.state.error?.message || i18n.t("errorBoundary.description")}
              </p>
              <button onClick={() => { this.setState({ hasError: false, error: null }); window.location.href = "/"; }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-500 to-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-red-500/20 transition-all duration-200 hover:shadow-red-500/30 hover:scale-[1.02] active:scale-[0.98]">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
                </svg>
                {i18n.t("errorBoundary.goHome")}
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
