'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, RotateCcw, School } from 'lucide-react';

interface PortalErrorBoundaryProps {
  children: ReactNode;
  portalLabel?: string;
}

interface PortalErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class PortalErrorBoundary extends Component<
  PortalErrorBoundaryProps,
  PortalErrorBoundaryState
> {
  constructor(props: PortalErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): PortalErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected portal rendering error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PortalErrorBoundary]', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleResetCacheAndReload = () => {
    if (typeof window !== 'undefined') {
      try {
        const rawSession = window.localStorage.getItem('fsd_active_session_v3');
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as { email?: string } | null;
          const email = parsed?.email?.trim().toLowerCase();
          if (email) {
            window.localStorage.removeItem(`fsd_school_workspace_v5_email_${encodeURIComponent(email)}`);
          }
        }
        window.localStorage.removeItem('fsd_school_workspace_v5_shared');
        window.localStorage.removeItem('fsd_active_session_v3');
      } catch {
        // Ignore storage cleanup errors
      }
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#083463] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-[#083463]/10 text-[#083463] flex items-center justify-center">
              <School className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                {this.props.portalLabel || 'School Portal'} Recovery
              </h1>
              <p className="mt-1 text-xs text-slate-600">
                The view encountered an unexpected browser cache error and paused safely.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-mono text-slate-600 break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0B46A8] px-4 py-2.5 text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Reload Portal
              </button>
              <button
                type="button"
                onClick={this.handleResetCacheAndReload}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Local Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
