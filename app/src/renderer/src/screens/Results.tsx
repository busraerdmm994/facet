import { Fragment, useMemo, useState } from 'react'
import { Icon } from '@/components/Icon'
import { OTHER_COLOR, detectorName, purposeInfo, recognizerName } from '@/data/catalog'
import { api, formatTime, personColor, personLabel } from '@/data/api'
import type { MapPoint, Person, Session } from '@/data/types'

type Tab = 'people' | 'map' | 'timeline'

interface Props {
  session: Session
  onBack: () => void
}

/** Eski kayıtlarda renk sırası yoksa mevcut sıra kullanılır. */
const withColors = (people: Person[]) => people.map((p, i) => ({ ...p, colorIndex: p.colorIndex ?? i }))

export function Results({ session: initial, onBack }: Props) {
  const [session, setSession] = useState<Session>(() => ({ ...initial, people: withColors(initial.people) }))
  const [tab, setTab] = useState<Tab>('people')
  const [notice, setNotice] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const info = purposeInfo(session.purpose)
  const people = session.people

  async function persist(next: Session) {
    setSession(next)
    await api().updateSession(next.id, { people: next.people, map: next.map, personCount: next.people.length })
  }

  async function doExport() {
    setExporting(true)
    setNotice(null)
    try {
      const r = await api().exportSession(session.id, session.purpose === 'archive' ? 'folders' : 'report')
      if (r) {
        setNotice(
          session.purpose === 'archive'
            ? `${people.length} kişi klasörüne ${r.files} fotoğraf kopyalandı.`
            : 'Rapor kaydedildi (CSV ve JSON).'
        )
      }
    } catch (e) {
      setNotice(`Dışa aktarılamadı: ${(e as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  const tabs: { id: Tab; name: string }[] = [
    { id: 'people', name: 'Kişiler' },
    { id: 'map', name: 'Benzerlik haritası' },
    ...(session.purpose === 'video' ? [{ id: 'timeline' as Tab, name: 'Zaman çizelgesi' }] : [])
  ]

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
            <span className="hero-number">{people.length}</span>
            <span className="hero-unit">kişi</span>
          </div>
          <div className="hero-facts">
            <span>
              <strong>{session.faceCount.toLocaleString('tr-TR')}</strong> yüz
            </span>
            <span>
              <strong>
                {session.purpose === 'video' ? formatTime(session.durationSec ?? 0) : session.photoCount.toLocaleString('tr-TR')}
              </strong>{' '}
              {session.purpose === 'video' ? 'kayıt' : 'fotoğraf'}
            </span>
            <span>
              <strong>{session.unmatchedCount}</strong> yüz hiçbir kişiye eşleşmedi
            </span>
            <span className="muted">
              {detectorName(session.settings.detector)} ve {recognizerName(session.settings.recognizer)}, {session.elapsedSec.toFixed(0)} sn
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, maxWidth: 320 }}>
          <button className="btn btn-primary" onClick={doExport} disabled={exporting || people.length === 0}>
            <Icon name="export" size={16} />
            {exporting ? 'Aktarılıyor' : session.purpose === 'archive' ? 'Kişi klasörlerine ayır' : 'Raporu kaydet'}
          </button>
          {notice && (
            <span className="muted small" role="status" style={{ textAlign: 'right' }}>
              {notice}
            </span>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
          </button>
        ))}
      </div>

      {people.length === 0 && (
        <div className="panel empty">
          Hiçbir kişi ayrılamadı: her yüz eşleşmeyen yüzlere düştü. "Bir kişi için en az yüz" ayarını düşürüp yeniden dene.
        </div>
      )}
      {tab === 'people' && people.length > 0 && <PeopleTab session={session} persist={persist} />}
      {tab === 'map' && <MapTab people={people} points={session.map} unmatched={session.unmatchedCount} />}
      {tab === 'timeline' && <TimelineTab people={people} duration={session.durationSec ?? 0} />}
    </div>
  )
}

/* ---------------- Kişiler ---------------- */

function PeopleTab({ session, persist }: { session: Session; persist: (s: Session) => Promise<void> }) {
  const people = session.people
  const [selected, setSelected] = useState<string[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const open = people.find((p) => p.id === openId) ?? null
  const openIndex = open ? people.indexOf(open) : -1

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }

  async function merge() {
    const [keepId, ...rest] = selected
    const keepIdx = people.findIndex((p) => p.id === keepId)
    const keep = people[keepIdx]
    const absorbed = people.filter((p) => rest.includes(p.id))
    const merged: Person = {
      ...keep,
      name: keep.name || absorbed.find((p) => p.name)?.name || null,
      faceCount: keep.faceCount + absorbed.reduce((a, p) => a + p.faceCount, 0),
      thumbs: [...keep.thumbs, ...absorbed.flatMap((p) => p.thumbs)].slice(0, 24),
      sources: [...new Set([...keep.sources, ...absorbed.flatMap((p) => p.sources)])].sort(),
      appearances: [...keep.appearances, ...absorbed.flatMap((p) => p.appearances)].sort((a, b) => a[0] - b[0])
    }
    const next = people.filter((p) => !rest.includes(p.id)).map((p) => (p.id === keepId ? merged : p))
    // Harita noktalarının kişi sırası yeni diziye taşınır.
    const remap = new Map<number, number>()
    people.forEach((p, i) => {
      const target = rest.includes(p.id) ? keepId : p.id
      remap.set(i, next.findIndex((q) => q.id === target))
    })
    const map = session.map.map((pt) => (pt.p < 0 ? pt : { ...pt, p: remap.get(pt.p) ?? pt.p }))
    setSelected([])
    if (keepIdx >= 0) setOpenId(keepId)
    await persist({ ...session, people: next, map })
  }

  async function rename(id: string, name: string) {
    const clean = name.trim() || null
    if ((people.find((p) => p.id === id)?.name || null) === clean) return
    await persist({ ...session, people: people.map((p) => (p.id === id ? { ...p, name: clean } : p)) })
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
                  {[0, 1, 2].map((k) =>
                    p.thumbs[k] ? (
                      <img key={k} className="face" src={p.thumbs[k]} alt="" />
                    ) : (
                      <span key={k} className="face" style={{ background: 'var(--line-soft)' }} />
                    )
                  )}
                </div>
                <div className="person-meta">
                  <span className="swatch" style={{ background: personColor(p, i) }} />
                  <span className={`person-name${p.name ? '' : ' unnamed'}`}>{personLabel(p, i)}</span>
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
        </div>

        {open && (
          <aside className="panel detail" aria-label="Kişi ayrıntısı">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="swatch" style={{ background: personColor(open, openIndex), width: 12, height: 12 }} />
              <input
                key={open.id}
                className="text-input"
                defaultValue={open.name ?? ''}
                placeholder="İsim ver"
                aria-label="Kişinin adı"
                onBlur={(e) => void rename(open.id, e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <button className="btn btn-quiet" style={{ padding: 8 }} aria-label="Kapat" onClick={() => setOpenId(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <p className="muted" style={{ margin: '10px 0 0' }}>
              {open.faceCount} yüz, {open.sources.length} {session.purpose === 'video' ? 'kayıt' : 'fotoğraf'}. En temsil edici yüzler önce.
            </p>
            <div className="detail-grid">
              {open.thumbs.map((src, k) => (
                <img key={k} className="face" src={src} alt="" />
              ))}
            </div>
          </aside>
        )}
      </div>

      {session.unmatchedThumbs.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2 className="h2" style={{ fontSize: 15 }}>
            Eşleşmeyen yüzler
          </h2>
          <p className="muted small" style={{ margin: '4px 0 10px' }}>
            Hiçbir kişiye yeterince benzemeyen ya da tek görünen yüzler. Arka plandaki insanlar çoğunlukla buraya düşer.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {session.unmatchedThumbs.map((src, k) => (
              <img key={k} src={src} alt="" style={{ width: 52, height: 52, borderRadius: 6, opacity: 0.85 }} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/* ---------------- Benzerlik haritası ---------------- */

function MapTab({ people, points, unmatched }: { people: Person[]; points: MapPoint[]; unmatched: number }) {
  const [focus, setFocus] = useState<number | null>(null)
  const [hover, setHover] = useState<{ pt: MapPoint; px: number; py: number } | null>(null)
  const W = 720
  const H = 470
  const sx = (x: number) => 20 + x * (W - 40)
  const sy = (y: number) => 20 + y * (H - 40)
  // Eşleşmeyenler altta, kişiler üstte çizilir.
  const ordered = useMemo(() => [...points].sort((a, b) => (a.p < 0 ? -1 : 0) - (b.p < 0 ? -1 : 0)), [points])

  return (
    <div className="map-wrap">
      <div className="chart-card">
        <div style={{ marginBottom: 6 }}>
          <span className="muted">
            Her nokta bir yüz. Yüz vektörleri PCA ile iki boyuta indirildi: birbirine benzeyen yüzler yan yana düşer.
          </span>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', display: 'block' }}
          role="img"
          aria-label="Yüzlerin 2 boyutlu benzerlik haritası"
          onMouseLeave={() => setHover(null)}
        >
          {ordered.map((pt, i) => {
            const person = pt.p >= 0 ? people[pt.p] : null
            const dim = focus !== null && pt.p !== focus
            return (
              <circle
                key={i}
                cx={sx(pt.x)}
                cy={sy(pt.y)}
                r={person ? 4.5 : 3.5}
                fill={person ? personColor(person, pt.p) : 'none'}
                stroke={person ? '#fff' : OTHER_COLOR}
                strokeWidth={person ? 1.5 : 1.3}
                opacity={dim ? 0.1 : 1}
                onMouseEnter={() => setHover({ pt, px: sx(pt.x) / W, py: sy(pt.y) / H })}
              />
            )
          })}
        </svg>
        {hover && (
          <div className="tooltip" style={{ left: `calc(16px + ${hover.px} * (100% - 32px))`, top: `calc(40px + ${hover.py} * (100% - 56px))` }}>
            {hover.pt.p >= 0 && people[hover.pt.p] ? (
              <>
                <strong>{personLabel(people[hover.pt.p], hover.pt.p)}</strong>{' '}
                <span className="muted">{people[hover.pt.p].faceCount} yüz</span>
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
              className={focus === i ? 'on' : ''}
              aria-pressed={focus === i}
              onMouseEnter={() => setFocus(i)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(i)}
              onBlur={() => setFocus(null)}
            >
              <span className="swatch" style={{ background: personColor(p, i) }} />
              <span>{personLabel(p, i)}</span>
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
  const span = Math.max(duration, 1)
  const ticks = Array.from({ length: 7 }, (_, i) => (span / 6) * i)
  const screenTime = (p: Person) => p.appearances.reduce((a, [s, e]) => a + (e - s), 0)
  const rows = people.map((p, i) => ({ p, i })).sort((a, b) => screenTime(b.p) - screenTime(a.p))

  return (
    <div className="chart-card" style={{ paddingTop: 20 }} onMouseLeave={() => setHover(null)}>
      <p className="muted" style={{ margin: '0 0 14px' }}>
        Kişiler ekranda en uzun kalandan en kısaya sıralı.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr 90px', gap: '10px 16px', alignItems: 'center' }}>
        <span />
        <div style={{ position: 'relative', height: 16 }}>
          {ticks.map((t) => (
            <span key={t} className="muted small" style={{ position: 'absolute', left: `${(t / span) * 100}%`, transform: 'translateX(-50%)' }}>
              {formatTime(t)}
            </span>
          ))}
        </div>
        <span className="muted small" style={{ textAlign: 'right' }}>
          Ekranda
        </span>
        {rows.map(({ p, i }) => {
          const label = personLabel(p, i)
          const color = personColor(p, i)
          return (
            <Fragment key={p.id}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                {p.thumbs[0] && <img src={p.thumbs[0]} alt="" style={{ width: 30, height: 30, borderRadius: 6, flex: 'none' }} />}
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
                      left: `${(s / span) * 100}%`,
                      width: `max(4px, calc(${((e - s) / span) * 100}% - 2px))`,
                      top: -3,
                      bottom: -3,
                      background: color,
                      borderRadius: 4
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
