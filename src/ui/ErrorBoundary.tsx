import { Component } from 'react';
import type { ReactNode } from 'react';

/** Last line of defence: if the interface crashes, offer a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="title-screen">
        <div className="title-card">
          <div className="title-logo">🧹</div>
          <h2>Something went wrong</h2>
          <p className="muted">Your museum is saved. Reloading usually fixes it.</p>
          <button className="btn big primary" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
}
