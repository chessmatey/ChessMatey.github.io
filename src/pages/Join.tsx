import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { friendlyError, joinGame } from '../lib/online'

/** /join/:code — opens an invitation link. */
export default function Join() {
  const { code = '' } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (loading || !user || started.current) return
    started.current = true
    joinGame(code)
      .then((g) => navigate(`/game/${g.id}`, { replace: true }))
      .catch((e: Error) => setError(friendlyError(e.message)))
  }, [loading, user, code, navigate])

  if (loading) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" /></div>
  if (!user) return <Navigate to="/login" replace />
  return (
    <div className="card mx-auto max-w-md text-center">
      {error ? (
        <>
          <h1 className="font-display text-xl font-bold">Couldn't join</h1>
          <p role="alert" className="mt-1 text-sm text-red-500">{error}</p>
          <Link to="/online" className="btn-primary mt-4">Back to lobby</Link>
        </>
      ) : (
        <>
          <span className="spinner" aria-label="Joining" />
          <p className="mt-3 text-sm">Joining game…</p>
        </>
      )}
    </div>
  )
}
