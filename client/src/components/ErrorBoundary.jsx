import React from 'react';

// A page that fails to load after a deploy (old tab, chunk file no longer on the server)
// reloads itself once; any other render error shows a message instead of a blank page.
const isChunkError = (e) => /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically/i.test(String(e?.message || e));

export class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    console.error(error);
    if (isChunkError(error) && !sessionStorage.getItem('vl_reloaded')) {
      sessionStorage.setItem('vl_reloaded', '1');
      window.location.reload();
    }
  }
  componentDidUpdate(prev) {
    // Navigating to another page clears the error.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="container page state-msg stack">
        <h1 className="h2">Something went wrong on this page</h1>
        <p className="muted">Please reload. If you use automatic page translation, try turning it off for this site.</p>
        <code className="muted small">{String(this.state.error?.message || this.state.error).slice(0, 300)}</code>
        <div><button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button></div>
      </div>
    );
  }
}
