import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md pt-16 text-center">
      <p className="font-display text-6xl font-bold text-gold-500">404</p>
      <h1 className="mt-2 font-display text-2xl font-bold">That square is empty</h1>
      <p className="mt-1 text-ink-500 dark:text-ink-300">The page you were looking for doesn't exist.</p>
      <Link to="/" className="btn-primary mt-5">
        Back to home
      </Link>
    </div>
  )
}
