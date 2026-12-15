import { Fragment, useMemo, useState } from 'react'
import { FaceGlyph } from '@/components/FaceGlyph'
import { Icon } from '@/components/Icon'
import { OTHER_COLOR, purposeInfo } from '@/data/catalog'
import { peopleFor, rng } from '@/data/mock'
import type { Person, Session } from '@/data/types'

type Tab = 'people' | 'map' | 'timeline'

interface Props {
  session: Session
  onBack: () => void
}

export function Results({ session, onBack }: Props) {
  const [people, setPeople] = useState<Person[]>(() => peopleFor(session))
  const [tab, setTab] = useState<Tab>('people')
  const [notice, setNotice] = useState<string | null>(null)
  const info = purposeInfo(session.purpose)
  const hiddenPeople = session.personCount - peopleFor(session).length
  const personTotal = people.length + hiddenPeople

  const tabs: { id: Tab; name: string }[] = [
    { id: 'people', name: 'Kişiler' },
    { id: 'map', name: 'Benzerlik haritası' },
    ...(session.purpose === 'video' ? [{ id: 'timeline' as Tab, name: 'Zaman çizelgesi' }] : [])
  ]

  const exportLabel = session.purpose === 'archive' ? 'Kişi klasörlerine ayır' : 'Raporu kaydet'

  return (
    <div className="screen-inner">
      <button className="btn btn-quiet back" onClick={onBack}>
        <Icon name="back" size={16} /> Oturumlar
      </button>

      <div className="results-hero">
        <div>
          <p className="muted" style={{ margin: '0 0 10px' }}>
            {session.name}, {info.title.toLocaleLowerCase('tr-TR')}
          </p>
          <div>
            <span className="hero-number">{personTotal}</span>
            <span className="hero-unit">kişi</span>
          </div>
          <div className="hero-facts">
            <span>
              <strong>{session.faceCount.toLocaleString('tr-TR')}</strong> yüz
            </span>
            <span>
              <strong>
                {session.purpose === 'video'
                  ? formatTime(session.durationSec ?? 0)
                  : session.photoCount.toLocaleString('tr-TR')}
              </strong>{' '}
              {session.purpose === 'video' ? 'kayıt' : 'fotoğraf'}
            </span>
            <span>
              <strong>{session.unmatchedCount}</strong> yüz hiçbir kişiye eşleşmedi
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <button className="btn btn-primary" onClick={() => setNotice('Dışa aktarma, yüz işleme motoru bağlandığında çalışacak.')}>
            <Icon name="export" size={16} /> {exportLabel}
          </button>
          {notice && <span className="muted small" role="status">{notice}</span>}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
          </button>
        ))}
      </div>

      {tab === 'people' && <PeopleTab people={people} setPeople={setPeople} hiddenCount={hiddenPeople} />}
      {tab === 'map' && <MapTab people={people} unmatched={session.unmatchedCount} seed={session.id} />}
      {tab === 'timeline' && <TimelineTab people={people} duration={session.durationSec ?? 0} />}
    </div>
  )
}

/* ---------------- Kişiler ---------------- */

function PeopleTab({
  people,
  setPeople,
  hiddenCount
}: {
  people: Person[]
  setPeople: (fn: (p: Person[]) => Person[]) => void
  hiddenCount: number
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const open = people.find((p) => p.id === openId) ?? null

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }

  function merge() {
    setPeople((list) => {
      const [keepId, ...rest] = selected
      const keep = list.find((p) => p.id === keepId)!
      const absorbed = list.filter((p) => rest.includes(p.id))
      const merged: Person = {
        ...keep,
        name: keep.name ?? absorbed.find((p) => p.name)?.name ?? null,
        faceCount: keep.faceCount + absorbed.reduce((a, p) => a + p.faceCount, 0),
        faceSeeds: [...keep.faceSeeds, ...absorbed.flatMap((p) => p.faceSeeds)].slice(0, 16),
        appearances: [...keep.appearances, ...absorbed.flatMap((p) => p.appearances)].sort((a, b) => a[0] - b[0])
      }
      return list.filter((p) => !rest.includes(p.id)).map((p) => (p.id === keepId ? merged : p))
    })
    setSelected([])
  }

  function rename(id: string, name: string) {
    setPeople((list) => list.map((p) => (p.id === id ? { ...p, name: name.trim() || null } : p)))
  }

  return (
    <>
      <div className="people-toolbar">
        {selected.length > 0 ? (
          <>
            <span>
              <strong>{selected.length}</strong> kişi seçildi
            </span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-quiet" onClick={() => setSelected([])}>
                Seçimi kaldır
              </button>
              <button className="btn btn-primary" disabled={selected.length < 2} onClick={merge}>
                <Icon name="merge" size={16} /> Aynı kişi, birleştir
              </button>
            </span>
          </>
        ) : (
          <span className="muted">
            Aynı kişi iki gruba bölünmüşse kartlardaki daireyle seçip birleştir. İsim vermek için bir kişiyi aç.
          </span>
        )}
      </div>

      <div className={`people-layout${open ? ' with-detail' : ''}`}>
        <div className="people">
          {people.map((p, i) => {
            const isSel = selected.includes(p.id)
            return (
              <div
                key={p.id}
                className={`person${isSel ? ' selected' : ''}${openId === p.id ? ' open' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(openId === p.id ? null : p.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setOpenId(openId === p.id ? null : p.id)
                  }
                }}
              >
                <div className="person-faces">
                  {p.faceSeeds.slice(0, 3).map((s) => (
                    <FaceGlyph key={s} seed={s} identity={p.identity} tint={p.color} />
                  ))}
                </div>
                <div className="person-meta">
                  <span className="swatch" style={{ background: p.color }} />
                  <span className={`person-name${p.name ? '' : ' unnamed'}`}>{p.name ?? `Kişi ${i + 1}`}</span>
                  <span className="person-count">{p.faceCount}</span>
                </div>
                <button
                  className={`check${isSel ? ' on' : ''}`}
                  aria-label={isSel ? 'Seçimden çıkar' : 'Birleştirmek için seç'}
                  aria-pressed={isSel}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(p.id)
                  }}
                >
                  {isSel && <Icon name="check" size={14} />}
                </button>
              </div>
            )
          })}
          {hiddenCount > 0 && (
            <div className="person" style={{ display: 'grid', placeItems: 'center', cursor: 'default', minHeight: 180 }}>
              <span className="muted" style={{ textAlign: 'center' }}>
                <strong style={{ color: 'var(--ink)', fontSize: 22, display: 'block' }}>+{hiddenCount}</strong>
                kişi daha
              </span>
            </div>
          )}
        </div>

        {open && (
          <aside className="panel detail" aria-label="Kişi ayrıntısı">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="swatch" style={{ background: open.color, width: 12, height: 12 }} />
              <input
                key={open.id}
                className="text-input"
                defaultValue={open.name ?? ''}
                placeholder="İsim ver"
                aria-label="Kişinin adı"
                onBlur={(e) => rename(open.id, e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <button className="btn btn-quiet" style={{ padding: 8 }} aria-label="Kapat" onClick={() => setOpenId(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <p className="muted" style={{ margin: '10px 0 0' }}>
              {open.faceCount} yüz. Yanlış eklenmiş bir yüz görürsen üzerine tıklayıp gruptan çıkarabileceksin.
            </p>
            <div className="detail-grid">
              {open.faceSeeds.map((s) => (
                <FaceGlyph key={s} seed={s} identity={open.identity} tint={open.color} />
              ))}
            </div>
          </aside>
        )}
      </div>
    </>
  )
}

/* ---------------- Benzerlik haritası ---------------- */

interface Dot {
  x: number
  y: number
  person: Person | null
}

function MapTab({ people, unmatched, seed }: { people: Person[]; unmatched: number; seed: string }) {
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<{ dot: Dot; px: number; py: number } | null>(null)
  const W = 720
  const H = 470

  const dots = useMemo(() => {
    const r = rng([...seed].reduce((a, c) => a + c.charCodeAt(0), 99))
    const gauss = () => {
      const u = 1 - r()
      const v = r()
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    }
    const out: Dot[] = []
    for (const p of people) {
      const n = Math.min(p.faceCount, 70)
      for (let i = 0; i < n; i++) {
        out.push({ x: p.center[0] + gauss() * 0.032, y: p.center[1] + gauss() * 0.032, person: p })
      }
    }
    for (let i = 0; i < Math.min(unmatched, 50); i++) {
      out.push({ x: 0.08 + r() * 0.84, y: 0.08 + r() * 0.84, person: null })
    }
    return out
  }, [people, unmatched, seed])

  const sx = (x: number) => 20 + x * (W - 40)
  const sy = (y: number) => 20 + y * (H - 40)

  return (
    <div className="map-wrap">
      <div className="chart-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span className="muted">
            Her nokta bir yüz. Birbirine benzeyen yüzler yan yana düşer, her renk bir kişi.
          </span>
          <span className="muted small">Örnek veri</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Yüzlerin 2 boyutlu benzerlik haritası" onMouseLeave={() => setHover(null)}>
          {dots.map((d, i) => {
            const dim = focus && d.person?.id !== focus
            return (
              <circle
                key={i}
                cx={sx(d.x)}
                cy={sy(d.y)}
                r={d.person ? 4.5 : 3.5}
                fill={d.person ? d.person.color : 'none'}
                stroke={d.person ? '#fff' : OTHER_COLOR}
                strokeWidth={d.person ? 1.5 : 1.3}
                opacity={dim ? 0.12 : 1}
                onMouseEnter={() => setHover({ dot: d, px: sx(d.x) / W, py: sy(d.y) / H })}
              />
            )
          })}
        </svg>
        {hover && (
          <div className="tooltip" style={{ left: `calc(16px + ${hover.px} * (100% - 32px))`, top: `calc(46px + ${hover.py} * (100% - 62px))` }}>
            {hover.dot.person ? (
              <>
                <strong>{hover.dot.person.name ?? 'İsimsiz kişi'}</strong>{' '}
                <span className="muted">{hover.dot.person.faceCount} yüz</span>
              </>
            ) : (
              <span>Hiçbir kişiye eşleşmedi</span>
            )}
          </div>
        )}
      </div>
      <ul className="legend" aria-label="Kişiler">
        {people.map((p, i) => (
          <li key={p.id}>
            <button
              className={focus === p.id ? 'on' : ''}
              aria-pressed={focus === p.id}
              onMouseEnter={() => setFocus(p.id)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(p.id)}
              onBlur={() => setFocus(null)}
            >
              <span className="swatch" style={{ background: p.color }} />
              <span>{p.name ?? `Kişi ${i + 1}`}</span>
              <span className="count">{p.faceCount}</span>
            </button>
          </li>
        ))}
        <li>
          <button disabled style={{ cursor: 'default' }}>
            <span className="swatch" style={{ border: `1.3px solid ${OTHER_COLOR}`, borderRadius: '50%' }} />
            <span>Eşleşmeyen</span>
            <span className="count">{unmatched}</span>
          </button>
        </li>
      </ul>
    </div>
  )
}

/* ---------------- Zaman çizelgesi ---------------- */

function TimelineTab({ people, duration }: { people: Person[]; duration: number }) {
  const [hover, setHover] = useState<{ label: string; range: [number, number]; x: number; y: number } | null>(null)
  const ticks = Array.from({ length: 7 }, (_, i) => (duration / 6) * i)
  const screenTime = (p: Person) => p.appearances.reduce((a, [s, e]) => a + (e - s), 0)
  const rows = [...people].sort((a, b) => screenTime(b) - screenTime(a))

  return (
    <div className="chart-card" style={{ paddingTop: 20 }} onMouseLeave={() => setHover(null)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <span className="muted">Kişiler ekranda en uzun kalandan en kısaya sıralı.</span>
        <span className="muted small">Örnek veri</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr 90px', gap: '10px 16px', alignItems: 'center' }}>
        <span />
        <div style={{ position: 'relative', height: 16 }}>
          {ticks.map((t) => (
            <span key={t} className="muted small" style={{ position: 'absolute', left: `${(t / duration) * 100}%`, transform: 'translateX(-50%)' }}>
              {formatTime(t)}
            </span>
          ))}
        </div>
        <span className="muted small" style={{ textAlign: 'right' }}>
          Ekranda
        </span>
        {rows.map((p) => {
          const label = p.name ?? `Kişi ${people.indexOf(p) + 1}`
          return (
            <Fragment key={p.id}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ width: 28, height: 32, flex: 'none' }}>
                  <FaceGlyph seed={p.faceSeeds[0]} identity={p.identity} tint={p.color} />
                </span>
                <span className="person-name">{label}</span>
              </span>
              <div style={{ position: 'relative', height: 14, background: 'var(--line-soft)', borderRadius: 4 }}>
                {p.appearances.map(([s, e]) => (
                  <div
                    key={s}
                    onMouseEnter={(ev) => {
                      const box = (ev.currentTarget.closest('.chart-card') as HTMLElement).getBoundingClientRect()
                      const me = ev.currentTarget.getBoundingClientRect()
                      setHover({ label, range: [s, e], x: me.left - box.left + me.width / 2, y: me.top - box.top })
                    }}
                    style={{
                      position: 'absolute',
                      left: `${(s / duration) * 100}%`,
                      width: `max(4px, calc(${((e - s) / duration) * 100}% - 2px))`,
                      top: -3,
                      bottom: -3,
                      background: p.color,
                      borderRadius: 4,
                      cursor: 'default'
                    }}
                  />
                ))}
              </div>
              <span style={{ textAlign: 'right', fontWeight: 600 }}>{formatTime(screenTime(p))}</span>
            </Fragment>
          )
        })}
      </div>
      {hover && (
        <div className="tooltip" style={{ left: hover.x, top: hover.y }}>
          <strong>{hover.label}</strong>{' '}
          <span className="muted">
            {formatTime(hover.range[0])} ile {formatTime(hover.range[1])} arası, {Math.round(hover.range[1] - hover.range[0])} sn
          </span>
        </div>
      )}
    </div>
  )
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
