import { useEffect, useState } from 'react'

interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** Offers to install chessmatey as an app when the browser says it can (Chrome, Edge, Android). Hidden everywhere else and once installed. */
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt) }
    const onInstalled = () => setPrompt(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])
  if (!prompt) return null
  return (
    <button className="btn-primary w-full" onClick={() => { void prompt.prompt(); void prompt.userChoice.then(() => setPrompt(null)) }}>
      Install chessmatey as an app
    </button>
  )
}
