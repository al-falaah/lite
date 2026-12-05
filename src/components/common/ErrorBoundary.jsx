import { Component } from 'react';

// Catches a render error in part of the page so the user sees what went wrong
// and a way back, instead of a blank white screen. `onReset` (optional) runs
// before the boundary retries, e.g. to close a preview.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page section crashed:', error, info?.componentStack);
  }

  reset = () => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-6 text-sm text-red-900">
        <p className="font-semibold">Something went wrong showing this page.</p>
        <p className="mt-1 text-red-800/80 break-words">{String(error?.message || error)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={this.reset}
            className="px-3 py-1.5 rounded-md bg-white border border-red-200 font-medium hover:bg-red-100"
          >
            {this.props.resetLabel || 'Go back'}
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-md bg-red-700 text-white font-medium hover:bg-red-800"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
