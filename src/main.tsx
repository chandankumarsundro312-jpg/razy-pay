import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('DMAPAY runtime error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F6FA] text-[#172033] flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white rounded-3xl border border-[#E8ECF2] p-6 text-center space-y-4 shadow-sm">
            <h1 className="font-display font-extrabold text-lg text-[#172033]">
              Something went wrong
            </h1>
            <p className="text-xs text-[#5B6474] leading-relaxed">
              An unexpected display error occurred. Reload to continue safely — your account and balance are unaffected.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);

