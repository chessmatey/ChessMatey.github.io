import { Component, type ErrorInfo, type ReactNode } from 'react'

type State = { error: Error | null }

/** Shows what went wrong instead of leaving a blank white page if a page crashes while rendering. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('chessmatey crashed while rendering:', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-lg p-6 text-ink-900 dark:text-ink-50">
        <h1 className="text-xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-sm">
          chessmatey hit an unexpected error. Reloading usually fixes it. If it keeps happening, please report the message below.
        </p>
        <pre className="mt-3 overflow-auto rounded-lg bg-ink-100 p-3 text-xs text-ink-900 dark:bg-ink-800 dark:text-ink-50">
          {String(error.message || error)}
        </pre>
        <button type="button" className="btn-primary mt-4" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
