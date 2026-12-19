import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import Login from './pages/Login'
import NotFound from './pages/NotFound'

// Heavier pages load on demand to keep the first paint fast.
const Play = lazy(() => import('./pages/Play'))
const Settings = lazy(() => import('./pages/Settings'))
const Lobby = lazy(() => import('./pages/Lobby'))
const Game = lazy(() => import('./pages/Game'))
const Join = lazy(() => import('./pages/Join'))
const Computer = lazy(() => import('./pages/Computer'))
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })))
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })))
const Clock = lazy(() => import('./pages/Clock'))
const Analysis = lazy(() => import('./pages/Analysis'))
const Puzzles = lazy(() => import('./pages/Puzzles'))
const LearnIndex = lazy(() => import('./pages/Learn').then((m) => ({ default: m.LearnIndex })))
const LessonView = lazy(() => import('./pages/Learn').then((m) => ({ default: m.LessonView })))
const Openings = lazy(() => import('./pages/Openings'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Friends = lazy(() => import('./pages/Friends'))
const Profile = lazy(() => import('./pages/Profile'))
const More = lazy(() => import('./pages/More'))
const Missions = lazy(() => import('./pages/Missions'))
const Archive = lazy(() => import('./pages/Archive'))
const Stats = lazy(() => import('./pages/Stats'))
const Practice = lazy(() => import('./pages/Practice'))
const Trainer = lazy(() => import('./pages/Trainer'))
const Editor = lazy(() => import('./pages/Editor'))
const Moderation = lazy(() => import('./pages/Moderation'))
const Clubs = lazy(() => import('./pages/Clubs'))
const ClubView = lazy(() => import('./pages/ClubView'))
const Tournaments = lazy(() => import('./pages/Tournaments'))
const TournamentView = lazy(() => import('./pages/TournamentView'))
const BattleLobby = lazy(() => import('./pages/PuzzleBattle').then((m) => ({ default: m.BattleLobby })))
const PuzzleBattle = lazy(() => import('./pages/PuzzleBattle'))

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
            <Route path="online" element={<Lobby />} />
            <Route path="game/:id" element={<Game />} />
            <Route path="join/:code" element={<Join />} />
            <Route path="computer" element={<Computer />} />
            <Route path="clock" element={<Clock />} />
            <Route path="privacy" element={<Privacy />} />
            <Route path="terms" element={<Terms />} />
            <Route path="analysis" element={<Analysis />} />
            <Route path="puzzles" element={<Puzzles />} />
            <Route path="learn" element={<LearnIndex />} />
            <Route path="learn/:id" element={<LessonView />} />
            <Route path="openings" element={<Openings />} />
            <Route path="trainer" element={<Trainer />} />
            <Route path="leaderboard" element={<Leaderboard />} />
            <Route path="friends" element={<Friends />} />
            <Route path="u/:username" element={<Profile />} />
            <Route path="more" element={<More />} />
            <Route path="missions" element={<Missions />} />
            <Route path="archive" element={<Archive />} />
            <Route path="stats" element={<Stats />} />
            <Route path="practice" element={<Practice />} />
            <Route path="editor" element={<Editor />} />
            <Route path="moderation" element={<Moderation />} />
            <Route path="clubs" element={<Clubs />} />
            <Route path="clubs/:id" element={<ClubView />} />
            <Route path="tournaments" element={<Tournaments />} />
            <Route path="tournaments/:id" element={<TournamentView />} />
            <Route path="battle" element={<BattleLobby />} />
            <Route path="battle/:id" element={<PuzzleBattle />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}
