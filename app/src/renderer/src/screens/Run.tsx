import { useEffect, useState } from 'react'
import { Prism, type Lane } from '@/components/Prism'
import { STAGES, purposeInfo } from '@/data/catalog'
import { api, personColor, personLabel, useJob } from '@/data/api'
import type { Session, SessionMeta } from '@/data/types'

interface Props {
  meta: SessionMeta
  jobId: string
  onDone: (session: Session) => void
  onBack: () => void
}

interface Progress {
  phase: 'scan' | 'embed' | 'cluster'
  done: number
  total: number
}

// Görüntü başına ilk dört aşama tek geçişte yapılır; bu yüzden birlikte ilerler.
const SCAN_STAGES = 4

export function Run({ meta, jobId, onDone, onBack }: Props) {
  const [progress, setProgress] = useState<Progress>({ phase: 'scan', done: 0, total: 0 })
  const [counts, setCounts] = useState({ units: 0, faces: 0, dropped: 0 })
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const video = meta.purpose === 'video'

  useJob(jobId, {
    progress: (p) => {
      const phase = p['stage'] as Progress['phase']
      setProgress({ phase, done: Number(p['done']), total: Number(p['total']) })
      if (phase === 'scan') {
        setCounts({ units: Number(p['done']), faces: Number(p['faces'] ?? 0), dropped: Number(p['dropped'] ?? 0) })
      }
    },
    done: (p) => setSession(p['session'] as Session),
    failed: (message) => (message === 'cancelled' ? onBack() : setError(message))
  })

  const finished = Boolean(session)
  useEffect(() => {
    if (finished || error) return
    const start = Date.now() - elapsed * 1000
    const t = setInterval(() => setElapsed((Date.now() - start) / 1000), 250)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, error])

  const fraction = progress.total ? progress.done / progress.total : 0
  const stageIdx = finished ? STAGES.length : progress.phase === 'scan' ? 0 : progress.phase === 'embed' ? 4 : 5
  const caption = finished
    ? 'Tamamlandı'
    : progress.phase === 'scan'
      ? 'Görüntüler işleniyor'
      : STAGES[stageIdx].title
  const detail = finished
    ? `${session!.elapsedSec.toFixed(1)} saniyede kişiler hazır`
    : progress.phase === 'scan'
      ? 'Ön işleme, tespit, hizalama ve kalite filtresi'
      : STAGES[stageIdx].detail
  const lanes: Lane[] | null = session
    ? session.people.map((p, i) => ({ key: p.id, color: personColor(p, i), label: personLabel(p, i), count: p.faceCount }))
    : null

  function stageState(i: number): { state: string; fill: number } {
    if (finished) return { state: 'done', fill: 1 }
    if (progress.phase === 'scan') return i < SCAN_STAGES ? { state: 'active', fill: fraction } : { state: '', fill: 0 }
    if (i < SCAN_STAGES) return { state: 'done', fill: 1 }
    if (progress.phase === 'embed') return i === 4 ? { state: 'active', fill: fraction } : { state: '', fill: 0 }
    return i === 5 ? { state: 'active', fill: 0.5 } : { state: 'done', fill: 1 }
  }

  async function cancel() {
    setCancelling(true)
    await api().cancelJob(jobId)
  }

  return (
    <div className="screen-inner">
      <div className="run-head">
        <div>
          <p className="muted" style={{ margin: 0 }}>
            {purposeInfo(meta.purpose).title}
          </p>
          <h1 className="h1">{meta.name}</h1>
        </div>
        {session ? (
          <button className="btn btn-primary" onClick={() => onDone(session)}>
            Sonuçları aç
          </button>
        ) : error ? (
          <button className="btn" onClick={onBack}>
            Ayarlara dön
          </button>
        ) : (
          <button className="btn" onClick={cancel} disabled={cancelling}>
            {cancelling ? 'Durduruluyor' : 'Durdur'}
          </button>
        )}
      </div>

      <ol className="stages" aria-label="İşlem aşamaları">
        {STAGES.map((s, i) => {
          const { state, fill } = stageState(i)
          return (
            <li key={s.id} className={`stage ${state}`} aria-current={state === 'active' ? 'step' : undefined}>
              <span className="stage-num">{i + 1}</span>
              <span className="stage-title">{s.title}</span>
              <span className="stage-bar" style={{ width: `${fill * 100}%`, opacity: state === 'done' ? 0.25 : 1 }} />
            </li>
          )
        })}
      </ol>

      {error ? (
        <div className="panel" role="alert" style={{ marginTop: 16 }}>
          <h2 className="h2">Gruplama tamamlanamadı</h2>
          <p style={{ margin: '8px 0 0' }}>{error}</p>
        </div>
      ) : (
        <div className="run-body">
          <section className="prism-stage" aria-live="polite">
            <div className="prism-caption">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.source}</span>
              <span style={{ flex: 'none' }}>{finished ? 'Bitti' : `${Math.floor(elapsed)} sn`}</span>
            </div>
            <Prism caption={caption} detail={detail} lanes={lanes} filtering={counts.dropped > 0} done={finished} />
          </section>

          <div className="counters">
            <Counter
              value={counts.units}
              of={progress.phase === 'scan' && progress.total ? progress.total : undefined}
              label={video ? 'kare incelendi' : 'fotoğraf işlendi'}
            />
            <Counter value={counts.faces} label="yüz bulundu" />
            <Counter value={counts.dropped} label="yüz kalite filtresinde elendi" />
            <Counter value={session?.personCount ?? 0} label="kişi ayrıldı" emph={finished} />
          </div>
        </div>
      )}
    </div>
  )
}

function Counter({ value, of, label, emph = false }: { value: number; of?: number; label: string; emph?: boolean }) {
  return (
    <div className={`counter${emph ? ' emph' : ''}`}>
      <div className="counter-value">
        {value.toLocaleString('tr-TR')}
        {of !== undefined && <span style={{ fontSize: 16, fontWeight: 500, opacity: 0.6 }}> / {of.toLocaleString('tr-TR')}</span>}
      </div>
      <div className="counter-label">{label}</div>
    </div>
  )
}
