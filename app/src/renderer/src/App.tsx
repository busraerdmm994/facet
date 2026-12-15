import { useState } from 'react'
import { Mark } from '@/components/Icon'
import { SAMPLE_SESSIONS } from '@/data/mock'
import type { Purpose, Session } from '@/data/types'
import { Home } from '@/screens/Home'
import { Lab } from '@/screens/Lab'
import { Results } from '@/screens/Results'
import { Run } from '@/screens/Run'
import { Setup } from '@/screens/Setup'

type View =
  | { name: 'home' }
  | { name: 'setup'; purpose: Purpose }
  | { name: 'run'; session: Session }
  | { name: 'results'; session: Session }
  | { name: 'lab' }

// Örnek kişi sayıları: motor bağlanana kadar yeni oturumlar bu aralıkta sonuç üretir.
const SAMPLE_OUTCOME: Record<Purpose, { photos: number; persons: number; duration?: number }> = {
  archive: { photos: 640, persons: 8 },
  count: { photos: 180, persons: 46 },
  video: { photos: 1200, persons: 5, duration: 480 }
}

export function App() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [sessions, setSessions] = useState<Session[]>(SAMPLE_SESSIONS)
  const place = view.name === 'lab' ? 'lab' : 'sessions'

  function startRun(purpose: Purpose, input: { name: string; source: string; settings: Session['settings'] }) {
    const o = SAMPLE_OUTCOME[purpose]
    const faceCount = Math.round(o.photos * (purpose === 'count' ? 6.2 : 1.8))
    const session: Session = {
      id: `s${Date.now()}`,
      name: input.name,
      purpose,
      source: input.source,
      createdAt: new Date().toISOString(),
      settings: input.settings,
      photoCount: o.photos,
      faceCount,
      personCount: o.persons,
      unmatchedCount: Math.round(faceCount * 0.06),
      durationSec: o.duration
    }
    setSessions((list) => [session, ...list])
    setView({ name: 'run', session })
  }

  return (
    <div className="shell">
      <header className="titlebar">
        <span className="wordmark">
          <Mark /> Facet
        </span>
        <nav aria-label="Bölümler">
          <button className="navlink" aria-current={place === 'sessions' ? 'page' : undefined} onClick={() => setView({ name: 'home' })}>
            Oturumlar
          </button>
          <button className="navlink" aria-current={place === 'lab' ? 'page' : undefined} onClick={() => setView({ name: 'lab' })}>
            Laboratuvar
          </button>
        </nav>
      </header>

      <main className="screen" key={view.name}>
        {view.name === 'home' && (
          <Home
            sessions={sessions}
            onStart={(purpose) => setView({ name: 'setup', purpose })}
            onOpen={(session) => setView({ name: 'results', session })}
          />
        )}
        {view.name === 'setup' && (
          <Setup
            purpose={view.purpose}
            onBack={() => setView({ name: 'home' })}
            onRun={(input) => startRun(view.purpose, input)}
          />
        )}
        {view.name === 'run' && (
          <Run
            session={view.session}
            onDone={() => setView({ name: 'results', session: view.session })}
            onCancel={() => {
              setSessions((list) => list.filter((s) => s.id !== view.session.id))
              setView({ name: 'setup', purpose: view.session.purpose })
            }}
          />
        )}
        {view.name === 'results' && <Results session={view.session} onBack={() => setView({ name: 'home' })} />}
        {view.name === 'lab' && <Lab />}
      </main>
    </div>
  )
}
