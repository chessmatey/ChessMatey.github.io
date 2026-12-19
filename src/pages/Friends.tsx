import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { challengeUser, friendlyError, joinGame } from '../lib/online'
import { backendConfigured, supabase } from '../lib/supabase'

interface Prof { id: string; username: string; last_seen_at: string | null }
interface Req { id: string; from_user: string; to_user: string }
interface Notif { id: number; kind: string; payload: Record<string, unknown>; read_at: string | null; created_at: string }
interface Msg { id: number; sender_id: string; recipient_id: string; body: string; created_at: string }

const isOnline = (p: Prof) => Boolean(p.last_seen_at && Date.now() - Date.parse(p.last_seen_at) < 3 * 60_000)
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export default function Friends() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [friends, setFriends] = useState<Prof[]>([])
  const [incoming, setIncoming] = useState<(Req & { from: Prof | undefined })[]>([])
  const [outgoing, setOutgoing] = useState<Set<string>>(new Set())
  const [notifs, setNotifs] = useState<Notif[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  /** friend id -> id of the public game they are playing right now (the same games the lobby already lists) */
  const [live, setLive] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Prof[] | null>(null)
  const [active, setActive] = useState<Prof | null>(null)
  const [thread, setThread] = useState<Msg[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const activeRef = useRef<Prof | null>(null)
  activeRef.current = active
  const me = user?.id

  const loadSocial = useCallback(async () => {
    if (!supabase || !me) return
    const c = supabase
    const [fs, rq, nt] = await Promise.all([
      c.from('friendships').select('user_a,user_b').or(`user_a.eq.${me},user_b.eq.${me}`),
      c.from('friend_requests').select('id,from_user,to_user').eq('status', 'pending').or(`from_user.eq.${me},to_user.eq.${me}`),
      c.from('notifications').select('id,kind,payload,read_at,created_at').order('created_at', { ascending: false }).limit(20),
    ])
    const friendIds = (fs.data ?? []).map((r: { user_a: string; user_b: string }) => (r.user_a === me ? r.user_b : r.user_a))
    const reqs = (rq.data ?? []) as Req[]
    const notifRows = (nt.data ?? []) as Notif[]
    const need = new Set<string>([...friendIds, ...reqs.map((r) => r.from_user), ...notifRows.map((n) => n.payload.from as string).filter(Boolean)])
    if (friendIds.length) {
      const list = friendIds.join(',')
      const lg = await c.from('games').select('id,white_id,black_id').eq('status', 'active').eq('is_public', true).or(`white_id.in.(${list}),black_id.in.(${list})`).limit(50)
      const map: Record<string, string> = {}
      for (const g of (lg.data ?? []) as { id: string; white_id: string | null; black_id: string | null }[]) {
        for (const pid of [g.white_id, g.black_id]) if (pid && friendIds.includes(pid) && !map[pid]) map[pid] = g.id
      }
      setLive(map)
    } else setLive({})
    const profs = need.size ? ((await c.from('profiles').select('id,username,last_seen_at').in('id', [...need])).data ?? []) as Prof[] : []
    const byId = new Map(profs.map((p) => [p.id, p]))
    setFriends(friendIds.map((i: string) => byId.get(i)).filter((p): p is Prof => Boolean(p)).sort((a, b) => Number(isOnline(b)) - Number(isOnline(a)) || a.username.localeCompare(b.username)))
    setIncoming(reqs.filter((r) => r.to_user === me).map((r) => ({ ...r, from: byId.get(r.from_user) })))
    setOutgoing(new Set(reqs.filter((r) => r.from_user === me).map((r) => r.to_user)))
    setNotifs(notifRows)
    setNames(Object.fromEntries(profs.map((p) => [p.id, p.username])))
  }, [me])

  const loadThread = useCallback(async (friend: Prof) => {
    if (!supabase || !me) return
    const { data } = await supabase.from('messages').select('id,sender_id,recipient_id,body,created_at')
      .or(`and(sender_id.eq.${me},recipient_id.eq.${friend.id}),and(sender_id.eq.${friend.id},recipient_id.eq.${me})`)
      .order('created_at', { ascending: true }).limit(100)
    setThread((data ?? []) as Msg[])
    await supabase.from('messages').update({ read_at: new Date().toISOString() }).eq('recipient_id', me).eq('sender_id', friend.id).is('read_at', null)
  }, [me])

  useEffect(() => { void loadSocial() }, [loadSocial])
  useEffect(() => { if (active) void loadThread(active) }, [active, loadThread])

  // live updates: new messages and notifications
  useEffect(() => {
    if (!supabase || !me) return
    const ch = supabase.channel(`social:${me}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${me}` }, () => { if (activeRef.current) void loadThread(activeRef.current) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, () => void loadSocial())
      .subscribe()
    const poll = window.setInterval(() => void loadSocial(), 30_000)
    return () => { window.clearInterval(poll); void supabase?.removeChannel(ch) }
  }, [me, loadSocial, loadThread])

  if (!backendConfigured) return <div className="card mx-auto max-w-md text-center"><h1 className="font-display text-2xl font-bold">Friends</h1><p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Friends and messages need a Supabase connection. See the README.</p></div>
  if (loading) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" /></div>
  if (!user || !supabase) return <div className="card mx-auto max-w-md space-y-3 text-center"><h1 className="font-display text-2xl font-bold">Friends</h1><p className="text-sm">Sign in to add friends and chat.</p><Link to="/login" className="btn-primary">Sign in</Link></div>

  const c = supabase
  const guard = async (fn: () => Promise<void>) => { setError(null); try { await fn() } catch (e) { setError(friendlyError((e as Error).message)) } }

  const search = (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (q.length < 2) return
    void guard(async () => {
      const { data, error: err } = await c.from('profiles').select('id,username,last_seen_at').ilike('username', `%${escapeLike(q)}%`).neq('id', user.id).limit(10)
      if (err) throw new Error(err.message)
      setResults((data ?? []) as Prof[])
    })
  }
  const addFriend = (p: Prof) => guard(async () => {
    const { error: err } = await c.from('friend_requests').insert({ from_user: user.id, to_user: p.id })
    if (err) throw new Error(err.code === '23505' ? 'A request between you two is already pending.' : err.message)
    await loadSocial()
  })
  const answer = (id: string, accept: boolean) => guard(async () => {
    const { error: err } = await c.rpc('respond_friend_request', { request_id: id, accept })
    if (err) throw new Error(err.message)
    await loadSocial()
  })
  const unfriend = (p: Prof) => guard(async () => {
    if (!window.confirm(`Remove ${p.username} from your friends?`)) return
    const { error: err } = await c.rpc('remove_friend', { other: p.id })
    if (err) throw new Error(err.message)
    if (active?.id === p.id) setActive(null)
    await loadSocial()
  })
  const challenge = (p: Prof) => guard(async () => {
    const g = await challengeUser(p.id, 600, 0, false, 'random')
    navigate(`/game/${g.id}`)
  })
  const sendMsg = (e: FormEvent) => {
    e.preventDefault()
    const body = draft.trim()
    if (!body || !active) return
    void guard(async () => {
      const { error: err } = await c.from('messages').insert({ sender_id: user.id, recipient_id: active.id, body })
      if (err) throw new Error(err.message)
      setDraft('')
      await loadThread(active)
    })
  }
  const markRead = (id: number) => guard(async () => { await c.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id); await loadSocial() })

  const describe = (n: Notif) => {
    const who = names[n.payload.from as string] ?? 'Someone'
    switch (n.kind) {
      case 'friend_request': return `${who} sent you a friend request.`
      case 'friend_accepted': return `${names[n.payload.user_id as string] ?? 'A player'} accepted your friend request.`
      case 'game_invite': return `${who} challenged you to a game.`
      case 'achievement': return `Achievement unlocked: ${String(n.payload.achievement_id ?? '').replace(/_/g, ' ')}.`
      case 'report_update': case 'moderation': case 'appeal_update': return String(n.payload.message ?? 'A moderator sent you an update.')
      default: return 'New notification.'
    }
  }
  const unread = notifs.filter((n) => !n.read_at)

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="font-display text-3xl font-bold">Friends</h1>
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

      {unread.length > 0 && (
        <section className="card space-y-2" aria-label="Notifications">
          <h2 className="font-display text-lg font-bold">Notifications ({unread.length})</h2>
          <ul className="divide-y divide-ink-100 dark:divide-ink-800">
            {unread.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>{describe(n)}</span>
                <span className="flex gap-2">
                  {n.kind === 'game_invite' && typeof n.payload.code === 'string' && (
                    <button className="btn-primary !py-1.5" onClick={() => guard(async () => { const g = await joinGame(n.payload.code as string); await markRead(n.id); navigate(`/game/${g.id}`) })}>Accept</button>
                  )}
                  <button className="btn-secondary !py-1.5" onClick={() => markRead(n.id)}>Dismiss</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 md:grid-cols-[320px_1fr]">
        <div className="space-y-5">
          <section className="card space-y-3" aria-label="Find players">
            <h2 className="font-display text-lg font-bold">Find players</h2>
            <form onSubmit={search} className="flex gap-2">
              <label className="sr-only" htmlFor="cm-find">Username</label>
              <input id="cm-find" className="input" placeholder="Search username" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button className="btn-secondary" disabled={query.trim().length < 2}>Go</button>
            </form>
            {results && (results.length === 0 ? <p className="text-sm text-ink-400">No players found.</p> : (
              <ul className="space-y-1">
                {results.map((p) => {
                  const isFriend = friends.some((f) => f.id === p.id)
                  return (
                    <li key={p.id} className="flex items-center justify-between text-sm">
                      <Link to={`/u/${p.username}`} className="font-semibold hover:text-gold-600">{p.username}</Link>
                      {isFriend ? <span className="text-xs text-ink-400">Friend</span> : outgoing.has(p.id) ? <span className="text-xs text-ink-400">Pending</span>
                        : <button className="btn-secondary !py-1" onClick={() => addFriend(p)}>Add</button>}
                    </li>
                  )
                })}
              </ul>
            ))}
          </section>

          {incoming.length > 0 && (
            <section className="card space-y-2" aria-label="Friend requests">
              <h2 className="font-display text-lg font-bold">Requests</h2>
              <ul className="space-y-2">
                {incoming.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-sm">
                    <span className="font-semibold">{r.from?.username ?? 'Player'}</span>
                    <span className="flex gap-1.5">
                      <button className="btn-primary !py-1" onClick={() => answer(r.id, true)}>Accept</button>
                      <button className="btn-secondary !py-1" onClick={() => answer(r.id, false)}>Decline</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card space-y-2" aria-label="Your friends">
            <h2 className="font-display text-lg font-bold">Your friends ({friends.length})</h2>
            {friends.length === 0 ? <p className="text-sm text-ink-500 dark:text-ink-300">No friends yet. Search for a username above.</p> : (
              <ul className="space-y-1">
                {friends.map((p) => (
                  <li key={p.id} className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-sm ${active?.id === p.id ? 'bg-ink-100 dark:bg-ink-800' : ''}`}>
                    <button className="flex items-center gap-2 font-semibold" onClick={() => setActive(p)}>
                      <span className={`h-2.5 w-2.5 rounded-full ${isOnline(p) ? 'bg-mint-500' : 'bg-ink-300'}`} aria-label={isOnline(p) ? 'Online' : 'Offline'} />
                      {p.username}
                    </button>
                    <span className="flex gap-1">
                      {live[p.id] && <Link to={`/game/${live[p.id]}`} className="btn-secondary !px-2 !py-1 !text-red-500" title={`Watch ${p.username}'s game live`} data-watch-friend>● Watch</Link>}
                      <button className="btn-secondary !px-2 !py-1" onClick={() => challenge(p)} title="Challenge to a 10 minute game">Play</button>
                      <button className="btn-secondary !px-2 !py-1" onClick={() => unfriend(p)} title="Remove friend" aria-label={`Remove ${p.username}`}>✕</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="card flex min-h-[420px] flex-col" aria-label="Messages">
          {!active ? (
            <p className="m-auto text-sm text-ink-500 dark:text-ink-300">Pick a friend to read and send messages.</p>
          ) : (
            <>
              <h2 className="mb-3 border-b border-ink-200/70 pb-2 font-display text-lg font-bold dark:border-white/[.07]">{active.username}</h2>
              <ul className="flex-1 space-y-2 overflow-y-auto pr-1" aria-live="polite">
                {thread.length === 0 && <li className="text-sm text-ink-400">No messages yet. Say hello!</li>}
                {thread.map((m) => (
                  <li key={m.id} className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${m.sender_id === user.id ? 'ml-auto bg-gold-500 text-ink-950' : 'bg-ink-100 dark:bg-ink-800'}`}>{m.body}</li>
                ))}
              </ul>
              <form onSubmit={sendMsg} className="mt-3 flex gap-2">
                <label className="sr-only" htmlFor="cm-msg">Message</label>
                <input id="cm-msg" className="input" maxLength={1000} placeholder="Write a message" value={draft} onChange={(e) => setDraft(e.target.value)} />
                <button className="btn-primary" disabled={!draft.trim()}>Send</button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
