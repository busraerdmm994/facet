import { useEffect, useMemo, useState } from 'react'
import { Prism } from '@/components/Prism'
import { STAGES, purposeInfo } from '@/data/catalog'
import { peopleFor } from '@/data/mock'
import type { Session } from '@/data/types'

interface Props {
  session: Session
  onDone: () => void
  onCancel: () => void
}

// Motor bağlanana kadar her aşama sabit bir sürede ilerliyormuş gibi gösterilir.
const STAGE_MS = 1700

export function Run({ session, onDone, onCancel }: Props) {
  const [elapsed, setElapsed] = useState(0)
  const total = STAGE_MS * STAGES.length
  const done = elapsed >= total
  const stage = Math.min(elapsed / STAGE_MS, STAGES.length)
  const stageIdx = Math.min(Math.floor(stage), STAGES.length - 1)
  const people = useMemo(() => peopleFor(session), [session])

  useEffect(() => {
    if (done) return
    const start = performance.now() - elapsed
    let raf = 0
    const tick = (t: number) => {
      setElapsed(Math.min(total, t - start))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done])

  // Sayaçlar aşamalara göre dolar: önce fotoğraflar, sonra yüzler, en son kişiler.
  const part = (from: number, to: number) => Math.max(0, Math.min(1, (stage - from) / (to - from)))
  const photos = Math.round(session.photoCount * part(0, 2))
  const faces = Math.round(session.faceCount * part(1, 3))
  const dropped = Math.round(session.unmatchedCount * 1.6 * part(3, 4))
  const persons = Math.round(session.personCount * part(5, 6))

  return (
    <div className="screen-inner">
      <div className="run-head">
        <div>
          <p className="muted" style={{ margin: 0 }}>
            {purposeInfo(session.purpose).title}
          </p>
          <h1 className="h1">{session.name}</h1>
        </div>
        {done ? (
          <button className="btn btn-primary" onClick={onDone}>
            Sonuçları aç
          </button>
        ) : (
          <button className="btn" onClick={onCancel}>
            Durdur
          </button>
        )}
      </div>

      <ol className="stages" aria-label="İşlem aşamaları">
        {STAGES.map((s, i) => {
          const state = i < stageIdx || done ? 'done' : i === stageIdx ? 'active' : ''
          const fill = done || i < stageIdx ? 1 : i === stageIdx ? stage - i : 0
          return (
            <li key={s.id} className={`stage ${state}`} aria-current={state === 'active' ? 'step' : undefined}>
              <span className="stage-num">{i + 1}</span>
              <span className="stage-title">{s.title}</span>
              <span className="stage-bar" style={{ width: `${fill * 100}%`, opacity: state === 'done' ? 0.25 : 1 }} />
            </li>
          )
        })}
      </ol>

      <div className="run-body">
        <section className="prism-stage" aria-live="polite">
          <div className="prism-caption">
            <span>{session.source}</span>
            <span>{done ? 'Bitti' : `%${Math.floor((elapsed / total) * 100)}`}</span>
          </div>
          <Prism stage={stage} people={people} done={done} />
        </section>

        <div className="counters">
          <Counter
            value={photos}
            label={session.purpose === 'video' ? 'kare incelendi' : 'fotoğraf işlendi'}
          />
          <Counter value={faces} label="yüz bulundu" />
          <Counter value={dropped} label="yüz kalite filtresinde elendi" />
          <Counter value={persons} label="kişi ayrıldı" emph={stageIdx === STAGES.length - 1} />
        </div>
      </div>
    </div>
  )
}

function Counter({ value, label, emph = false }: { value: number; label: string; emph?: boolean }) {
  return (
    <div className={`counter${emph ? ' emph' : ''}`}>
      <div className="counter-value">{value.toLocaleString('tr-TR')}</div>
      <div className="counter-label">{label}</div>
    </div>
  )
}
