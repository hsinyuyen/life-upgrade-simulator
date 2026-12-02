import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  /** Shown in the fallback so the user knows which part failed. */
  label: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** A crash in one screen shows a message and a retry button instead of a blank app. Stored data is untouched. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[${this.props.label}] render failed`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="rounded-2xl border border-[var(--bad)]/40 bg-[var(--surface)] p-4 text-sm">
        <p className="font-semibold text-[var(--bad)]">{this.props.label}發生錯誤</p>
        <p className="mt-1 break-words text-[var(--muted)]">{error.message}</p>
        <p className="mt-2 text-[var(--muted)]">你的紀錄都還在手機裡，沒有受影響。</p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-3 rounded-xl bg-[var(--surface-2)] px-4 py-2"
        >
          重試
        </button>
      </div>
    );
  }
}
