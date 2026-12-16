import { Fragment, useMemo, useState } from 'react'
import { Icon } from '@/components/Icon'
import { OTHER_COLOR, REVIEW_ZONES, detectorName, purposeInfo, recognizerName } from '@/data/catalog'
import { api, formatTime, personColor, personLabel } from '@/data/api'
import { addFace, createPerson, findPerson, mergePeople, openQuestions, removeFace } from '@/data/review'
import type { MapPoint, Person, ReviewQuestion, Session } from '@/data/types'

type Tab = 'people' | 'review' | 'map' | 'timeline'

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
  const openCount = openQuestions(session).length
  const thresholdNote = describeThresholdStep(session)

  async function persist(next: Session) {
    setSession(next)
    await api().updateSession(next.id, {
      people: next.people,
      map: next.map,
      personCount: next.people.length,
      unmatchedCount: next.unmatchedCount,
      unmatchedThumbs: next.unmatchedThumbs,
      reviewDone: next.reviewDone ?? [],
      aliases: next.aliases ?? {}
    })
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
    ...(session.review && session.review.length > 0
      ? [{ id: 'review' as Tab, name: openCount > 0 ? `Kontrol et (${openCount})` : 'Kontrol et' }]
      : []),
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
          {thresholdNote && (
            <p className="muted small" style={{ margin: '10px 0 0' }}>
              {thresholdNote}
            </p>
          )}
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

      {people.length === 0 && tab === 'people' && (
        <div className="panel empty">
          {openCount > 0
            ? `Hiçbir kişi kesin olarak ayrılamadı. Kararsız kalan ${openCount} durum "Kontrol et" sekmesinde seni bekliyor.`
            : 'Hiçbir kişi ayrılamadı: her yüz eşleşmeyen yüzlere düştü. "Bir kişi için en az yüz" ayarını düşürüp yeniden dene.'}
        </div>
      )}
      {tab === 'people' && people.length > 0 && <PeopleTab session={session} persist={persist} />}
      {tab === 'review' && <ReviewTab session={session} persist={persist} />}
      {tab === 'map' && <MapTab people={people} points={session.map} unmatched={session.unmatchedCount} />}
      {tab === 'timeline' && <TimelineTab people={people} duration={session.durationSec ?? 0} />}
    </div>
  )
}

/** Eşik adımının HDBSCAN sonucunu nasıl değiştirdiğini tek cümlede anlatır. */
function describeThresholdStep(session: Session): string | null {
  const t = session.thresholdStep
  if (!t || !t.zone) return null
  const parts = [
    t.created > 0 && `${t.created} yeni kişi açıldı (${t.createdFaces} yüz)`,
    t.merged > 0 && `${t.merged} grup çifti birleşti`,
    t.attached > 0 && `${t.attached} eşleşmeyen yüz bir kişiye eklendi`,
    t.ejected > 0 && `${t.ejected} yüz grubuna benzemediği için çıkarıldı`
  ].filter(Boolean)
  const rule = `${fmt(t.zone[1])} ve üstü aynı kişi, ${fmt(t.zone[0])} altı farklı kişi`
  return parts.length
    ? `Benzerlik eşiği (${rule}): ${parts.join(', ')}.`
    : `Benzerlik eşiği (${rule}) HDBSCAN sonucunda bir değişiklik gerektirmedi.`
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
    const keepId = selected[0]
    setSelected([])
    setOpenId(keepId)
    await persist(mergePeople(session, selected))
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

/* ---------------- Kontrol et ---------------- */

// Eşikle karşılaştırılan değerler yuvarlanmaz, kesilir: 0,397 "0,40" değil "0,39" görünür.
const fmt = (x: number) => (Math.floor(x * 100 + 1e-9) / 100).toFixed(2).replace('.', ',')

function ReviewTab({ session, persist }: { session: Session; persist: (s: Session) => Promise<void> }) {
  const [later, setLater] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const open = openQuestions(session)
  // Sonraya bırakılanlar, bırakıldıkları sırayla kuyruğun sonuna gider.
  const queue = [
    ...open.filter((q) => !later.includes(q.id)),
    ...later.map((id) => open.find((q) => q.id === id)).filter((q): q is ReviewQuestion => Boolean(q))
  ]
  const q = queue[0]
  const total = session.review?.length ?? 0
  const zone = REVIEW_ZONES[session.settings.recognizer]

  async function answer(next: Session, question: ReviewQuestion) {
    setBusy(true)
    try {
      await persist({ ...next, reviewDone: [...(next.reviewDone ?? []), question.id] })
      setLater((l) => l.filter((id) => id !== question.id))
    } finally {
      setBusy(false)
    }
  }

  if (!q) {
    return (
      <div className="panel empty">
        Kontrol edilecek bir şey kalmadı. Kümelemenin emin olamadığı {total} durumun hepsine bakıldı ya da ilgili gruplar
        birleştirildi.
      </div>
    )
  }

  const group = (id: string | undefined) => {
    const p = id ? findPerson(session, id) : undefined
    const i = p ? session.people.indexOf(p) : -1
    return p ? { p, i, label: personLabel(p, i), color: personColor(p, i) } : null
  }
  const main = q.kind === 'group' ? null : group(q.kind === 'pair' ? q.a : q.person)
  const second = q.kind === 'group' ? null : group(q.kind === 'pair' ? q.b : q.other)
  if (!main && q.kind !== 'group') return null

  const Strip = ({ g, note }: { g: NonNullable<ReturnType<typeof group>>; note?: string }) => (
    <div className="review-group">
      <div className="person-meta" style={{ marginTop: 0 }}>
        <span className="swatch" style={{ background: g.color }} />
        <span className={`person-name${g.p.name ? '' : ' unnamed'}`}>{g.label}</span>
        <span className="person-count">{g.p.faceCount} yüz</span>
      </div>
      <div className="review-faces">
        {g.p.thumbs.slice(0, 6).map((src, k) => (
          <img key={k} className="face" src={src} alt="" />
        ))}
      </div>
      {note && <span className="muted small">{note}</span>}
    </div>
  )

  const title =
    q.kind === 'group'
      ? 'Bu yüzler aynı kişi mi?'
      : q.kind === 'pair'
        ? 'Bu iki grup aynı kişi mi?'
        : q.kind === 'member'
          ? `Bu yüz ${main?.label} grubuna mı ait?`
          : `Eşleşmeyen bu yüz ${main?.label} grubuna mı ait?`

  const why =
    q.kind === 'group'
      ? `Hiçbir kişiye eşleşmeyen ${q.size} yüz kendi aralarında ortalama ${fmt(q.similarity)} benzer. Evet dersen yeni bir kişi açılır.`
      : q.kind === 'pair'
      ? `İki grubun yüzleri arasındaki ortalama benzerlik ${fmt(q.similarity)}.`
      : q.kind === 'member'
        ? `Yüzün kendi grubuna ortalama benzerliği ${fmt(q.similarity)}${
            second && q.otherSimilarity != null ? `, ${second.label} grubuna ${fmt(q.otherSimilarity)}` : ''
          }.`
        : `Yüzün bu gruba ortalama benzerliği ${fmt(q.similarity)}; kümeleme onu hiçbir gruba koymadı.`

  return (
    <div className="review">
      <div className="people-toolbar">
        <span className="muted">
          Kümeleme bazı yüzlerde emin olamadı. Cevapların gruplara hemen işlenir ve kaydedilir.
        </span>
        <span>
          <strong>{total - open.length + 1}</strong> / {total}
        </span>
      </div>

      <div className="panel review-card" aria-live="polite">
        <h2 className="h2" style={{ margin: 0 }}>
          {title}
        </h2>

        {q.kind === 'group' && (
          <div className="review-faces wide">
            {(q.members ?? []).slice(0, 12).map((m, k) => (
              <img key={k} className="face" src={m.thumb} alt="" />
            ))}
          </div>
        )}
        {main && (
        <div className={`review-body${q.kind === 'pair' ? ' pair' : second ? '' : ' single'}`}>
          {q.kind !== 'pair' && q.thumb && (
            <figure className="review-face">
              <img className="face" src={q.thumb} alt="Sorulan yüz" />
              <figcaption className="muted small">Sorulan yüz</figcaption>
            </figure>
          )}
          <Strip g={main} />
          {second && <Strip g={second} note={q.kind === 'member' ? 'Bu gruba da benziyor' : undefined} />}
        </div>
        )}

        <p className="muted small" style={{ margin: 0 }}>
          {why}
          {zone &&
            ` ${recognizerName(session.settings.recognizer)} ile ${fmt(zone[0])} ile ${fmt(zone[1])} arası kararsız bölge: bu aralıkta aynı ve farklı kişiler karışabiliyor.`}
        </p>

        <div className="review-actions">
          {q.kind === 'group' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => void answer(createPerson(session, q), q)}>
                Evet, yeni kişi olarak ekle
              </button>
              <button className="btn" disabled={busy} onClick={() => void answer(session, q)}>
                Hayır, farklı kişiler
              </button>
            </>
          )}
          {q.kind === 'pair' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => void answer(mergePeople(session, [q.a!, q.b!]), q)}>
                <Icon name="merge" size={16} /> Aynı kişi, birleştir
              </button>
              <button className="btn" disabled={busy} onClick={() => void answer(session, q)}>
                Farklı kişiler
              </button>
            </>
          )}
          {q.kind === 'member' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => void answer(session, q)}>
                Evet, burada kalsın
              </button>
              {second && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => void answer(addFace(removeFace(session, q), q, second.p.id, true), q)}
                >
                  {second.label} grubuna taşı
                </button>
              )}
              <button className="btn" disabled={busy} onClick={() => void answer(removeFace(session, q), q)}>
                Hayır, gruptan çıkar
              </button>
            </>
          )}
          {q.kind === 'unmatched' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => void answer(addFace(session, q, main!.p.id, true), q)}>
                Evet, bu kişiye ekle
              </button>
              <button className="btn" disabled={busy} onClick={() => void answer(session, q)}>
                Hayır
              </button>
            </>
          )}
          <button
            className="btn btn-quiet"
            disabled={busy || queue.length < 2}
            onClick={() => setLater((l) => [...l.filter((id) => id !== q.id), q.id])}
          >
            Sonra sor
          </button>
        </div>
      </div>
    </div>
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
