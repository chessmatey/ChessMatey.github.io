import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import ComingSoon from './pages/ComingSoon'
import Home from './pages/Home'
import Login from './pages/Login'
import NotFound from './pages/NotFound'

// Heavier pages load on demand to keep the first paint fast.
const Play = lazy(() => import('./pages/Play'))
const Settings = lazy(() => import('./pages/Settings'))

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack)
  }
  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="mx-auto max-w-md pt-16 text-center">
          <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">{this.state.error.message}</p>
          <button className="btn-primary mt-4" onClick={() => window.location.assign('/')}>
            Reload
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

const Loading = () => (
  <div className="flex justify-center py-24">
    <span className="spinner !h-8 !w-8" aria-label="Loading" />
  </div>
)

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="play" element={<Play />} />
            <Route path="login" element={<Login />} />
            <Route path="settings" element={<Settings />} />
            <Route
              path="computer"
              element={
                <ComingSoon
                  title="Play the computer"
                  phase="Phase 3"
                  blurb="Six difficulty levels powered by the Stockfish engine running in your browser."
                  needs="Needs the stockfish WebAssembly package; it is not wired up yet."
                />
              }
            />
            <Route
              path="puzzles"
              element={<ComingSoon title="Puzzles" phase="Phase 6" blurb="Rated tactics puzzles with verified solutions, hints and streaks." needs="Needs a puzzle dataset import." />}
            />
            <Route path="learn" element={<ComingSoon title="Lessons" phase="Phase 6" blurb="Interactive lessons on openings, tactics, checkmates and endgames." />} />
            <Route
              path="leaderboard"
              element={<ComingSoon title="Leaderboards" phase="Phase 5" blurb="Global, friends, weekly and monthly rankings from verified ratings." needs="The database function exists; the page does not." />}
            />
            <Route path="friends" element={<ComingSoon title="Friends" phase="Phase 5" blurb="Search players, send requests, chat and challenge friends." needs="The database tables and rules exist; the interface does not." />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}
