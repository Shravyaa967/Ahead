import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { clearPlannerData } from '../lib/storage';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // No analytics or diagnostics leave the browser: the error may contain
    // financial text from local state.
    console.error('Ahead could not render this view.', error, info.componentStack);
  }

  private resetPlanner = () => {
    clearPlannerData();
    window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="error-screen" id="main-content">
        <div className="card error-card">
          <span className="eyebrow">Ahead</span>
          <h1>This view could not be opened</h1>
          <p className="muted">
            Your planner data is still in this browser. Reload the app, or clear the local planner
            data if you think a saved entry caused the problem.
          </p>
          <div className="error-actions">
            <button type="button" onClick={() => window.location.reload()}>Reload Ahead</button>
            <button type="button" className="secondary" onClick={this.resetPlanner}>
              Clear local planner data
            </button>
          </div>
        </div>
      </main>
    );
  }
}
