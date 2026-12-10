import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('RemitWard UI Boundary:', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.assign('/dashboard');
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 text-center shadow-sm">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h1 className="mt-3 text-base font-semibold text-ink">Something went wrong</h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Your financial ledger data on the server is completely safe. Reload the Command Center to continue.
            </p>
            {this.state.message ? (
              <p className="mt-2 rounded bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-red-700">
                {this.state.message}
              </p>
            ) : null}
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-4 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Return to Command Center
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}