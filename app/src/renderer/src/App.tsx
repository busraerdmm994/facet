import { useCallback, useEffect, useState } from 'react'
import { Mark } from '@/components/Icon'
import { api, hasApi } from '@/data/api'
import type { Purpose, Session, SessionMeta, SessionSummary } from '@/data/types'
import { Home } from '@/screens/Home'
import { Lab } from '@/screens/Lab'
import { Results } from '@/screens/Results'
import { Run } from '@/screens/Run'
import { Setup } from '@/screens/Setup'

type View =
  | { name: 'home' }
  | { name: 'setup'; purpose: Purpose }
  | { name: 'run'; meta: SessionMeta; jobId: string }
  | { name: 'results'; session: Session }
  | { name: 'lab' }

export function App() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [openError, setOpenError] = useState<string | null>(null)
  const place = view.name === 'lab' ? 'lab' : 'sessions'

  const refresh = useCallback(async () => {
    if (hasApi()) setSessions((await api().listSessions()) as SessionSummary[])
  }, [])

  useEffect(() => {
    if (view.name === 'home') void refresh()
  }, [view.name, refresh])

  // Arka planda biten bir gruplama ve pencereye geri dönüş de listeyi tazeler.
  useEffect(() => {
    if (!hasApi()) return
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    const off = api().onJob((channel) => {
      if (channel === 'job:done') void refresh()
    })
    return () => {
      window.removeEventListener('focus', onFocus)
      off()
    }
  }, [refresh])

  async function startRun(purpose: Purpose, input: { name: string; source: string; settings: SessionMeta['settings'] }) {
    const meta: SessionMeta = {
      id: `s${Date.now().toString(36)}`,
      name: input.name,
      purpose,
      source: input.source,
      createdAt: new Date().toISOString(),
      settings: input.settings
    }
    const jobId = await api().startSession(meta)
    setView({ name: 'run', meta, jobId })
  }

  async function open(summary: SessionSummary) {
    const session = (await api().getSession(summary.id)) as Session | null
    if (session) setView({ name: 'results', session })
    else setOpenError('Bu oturumun kaydı bulunamadı.')
  }

  if (!hasApi()) {
    return (
      <div className="shell">
        <header className="titlebar">
          <span className="wordmark">
            <Mark /> Facet
          </span>
        </header>
        <main className="screen">
          <div className="screen-inner panel empty">Facet bir masaüstü uygulamasıdır. app klasöründe "npm run dev" ile başlatın.</div>
        </main>
      </div>
    )
  }

  return (
    <div className="shell">
      <header className="titlebar">
        <span className="wordmark">
          <Mark /> Facet
        </span>
        <nav aria-label="Bölümler">
          <button className="navlink" aria-current={place === 'sessions' ? 'page' : undefined} onClick={() => {
              setView({ name: 'home' })
              void refresh()
            }}>
            Oturumlar
          </button>
          <button className="navlink" aria-current={place === 'lab' ? 'page' : undefined} onClick={() => setView({ name: 'lab' })}>
            Laboratuvar
          </button>
        </nav>
      </header>

      <main className="screen" key={view.name}>
        {view.name === 'home' && (
          <>
            {openError && (
              <div className="screen-inner" role="alert">
                <p>{openError}</p>
              </div>
            )}
            <Home sessions={sessions} onStart={(purpose) => setView({ name: 'setup', purpose })} onOpen={(s) => void open(s)} />
          </>
        )}
        {view.name === 'setup' && (
          <Setup
            purpose={view.purpose}
            onBack={() => setView({ name: 'home' })}
            onRun={(input) => void startRun(view.purpose, input)}
          />
        )}
        {view.name === 'run' && (
          <Run
            meta={view.meta}
            jobId={view.jobId}
            onDone={(session) => setView({ name: 'results', session })}
            onBack={() => setView({ name: 'setup', purpose: view.meta.purpose })}
          />
        )}
        {view.name === 'results' && <Results session={view.session} onBack={() => setView({ name: 'home' })} />}
        {view.name === 'lab' && <Lab />}
      </main>
    </div>
  )
}
