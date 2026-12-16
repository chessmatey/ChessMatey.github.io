import { Link } from 'react-router-dom'

const UPDATED = '11 December 2026'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="card mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      <p className="text-xs text-ink-500 dark:text-ink-300">Last updated {UPDATED}</p>
      {children}
      <p className="text-xs text-ink-500 dark:text-ink-300">
        <Link to="/privacy" className="underline">Privacy policy</Link> · <Link to="/terms" className="underline">Terms of service</Link> ·{' '}
        <Link to="/" className="underline">Home</Link>
      </p>
    </article>
  )
}

const H = ({ children }: { children: React.ReactNode }) => <h2 className="font-display text-lg font-bold">{children}</h2>

export function Privacy() {
  return (
    <Shell title="Privacy policy">
      <p>chessmatey is a free chess website at chessmatey.github.io. This page says what we store and why. You can play against the computer and use the chess clock without an account, and nothing is sent to our servers when you do.</p>
      <H>What we store when you make an account</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your email address and a hashed password, or the name and email Google or GitHub gives us if you sign in with them.</li>
        <li>Your username, the skill level you picked at sign-up, your Elo ratings, and your game history.</li>
        <li>Your friends, messages, puzzle progress, achievements and settings.</li>
        <li>For fair play: the time each move took (measured by our server), how often your browser window lost focus while you were deciding a move, and a random identifier your browser makes once. We keep only a hash of that identifier so that moderators can see when several accounts are used from the same browser (for example to catch someone playing against themselves, or returning after a suspension). Families, schools and libraries share computers, so this is only ever context for a human moderator, never an automatic decision. It contains no personal details, clearing your browser's site data creates a new one, rows not seen for 180 days are deleted, and all of it is deleted with your account.</li>
        <li>Reports you send or that are made about you, and any suspension and appeal, so moderators can review them.</li>
      </ul>
      <H>What we use it for</H>
      <p>Only to run the site: signing you in, matching you with opponents, working out Elo, showing leaderboards and profiles, and letting friends message you. Your username, Elo and games are visible to other players. Your email is not.</p>
      <H>Sign in with Google</H>
      <p>We ask Google only for your basic profile and email address, to create and recognise your account. We do not read anything else in your Google account.</p>
      <H>Who holds the data</H>
      <p>Account data is stored with Supabase (database, sign-in and realtime). The website itself is served by GitHub Pages. We do not sell your data and we do not run advertising or tracking.</p>
      <H>On your device</H>
      <p>Your browser stores a sign-in session and your preferences (theme, board style, sound) so the site remembers you.</p>
      <H>Deleting your data</H>
      <p>Go to Settings and choose Delete account. This permanently deletes your account, Elo, friends, messages and progress. Games you played stay in your opponents' history without your name.</p>
      <H>Children</H>
      <p>chessmatey is meant for people old enough to have their own online account. If you are a parent and think your child has signed up in error, contact us and we will remove the account.</p>
      <H>Changes and contact</H>
      <p>If this policy changes, the date above changes. Questions or removal requests: open an issue at github.com/chessmatey/ChessMatey.github.io.</p>
    </Shell>
  )
}

export function Terms() {
  return (
    <Shell title="Terms of service">
      <p>By using chessmatey you agree to these terms. If you do not agree, please do not use the site.</p>
      <H>Playing fair</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>No cheating in rated games: no engines, no outside help, no sharing an account.</li>
        <li>No manipulating ratings, for example by losing on purpose to a friend.</li>
        <li>Be respectful in messages, names and profiles. No harassment, hate or spam.</li>
      </ul>
      <p>Accounts that break these rules can be warned, restricted or removed, and their rated games can be reversed.</p>
      <H>Your account</H>
      <p>You are responsible for your password and what happens on your account. You can delete it at any time in Settings.</p>
      <H>The service</H>
      <p>chessmatey is free and provided as it is, with no guarantee that it will always be available or error-free. Elo ratings are only meaningful on this site and are not official ratings. We may change or stop features at any time.</p>
      <H>Liability</H>
      <p>To the extent the law allows, we are not liable for any loss from using the site.</p>
      <H>Contact</H>
      <p>Open an issue at github.com/chessmatey/ChessMatey.github.io. See also the <Link to="/privacy" className="underline">privacy policy</Link>.</p>
    </Shell>
  )
}
