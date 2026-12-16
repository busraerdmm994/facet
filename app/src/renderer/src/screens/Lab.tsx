import { useEffect, useState } from 'react'
import { DETECTORS, RECOGNIZERS, REDUCERS, detectorName, recognizerName, reducerName } from '@/data/catalog'
import { api, useJob } from '@/data/api'
import type { Condition, LabResult, LabRow } from '@/data/types'

const METRICS = [
  { idx: 0, name: 'Saflık', note: 'Her grupta tek bir kişinin yüzleri ne kadar baskın' },
  { idx: 1, name: 'ARI', note: 'Gruplama gerçek kişilerle ne kadar örtüşüyor (şansa göre düzeltilmiş)' },
  { idx: 2, name: 'NMI', note: 'Gruplar ile gerçek kişiler arasındaki ortak bilgi' }
] as const

const CONDITIONS: { id: Condition; name: string; note: string }[] = [
  { id: 'normal', name: 'Normal', note: 'Değiştirilmemiş görüntüler' },
  { id: 'lowlight', name: 'Düşük ışık', note: 'Gamma 3 ile karartma ve sensör gürültüsü, tespitten önce uygulanır' },
  { id: 'pose', name: 'Poz', note: 'Yalnızca belirgin yan dönük yüzlerin fotoğrafları (burun ile göz ortası sapmasına göre en yüksek %35)' },
  { id: 'lowres', name: 'Düşük çözünürlük', note: 'Yüzler yaklaşık 24 piksele küçültülüp yeniden büyütülür' }
]

const combo = (r: LabRow) => `${detectorName(r.detector)} + ${recognizerName(r.recognizer)}`

export function Lab() {
  const [lab, setLab] = useState<LabResult | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [condition, setCondition] = useState<Condition>('normal')
  const [sortBy, setSortBy] = useState<0 | 1 | 2>(1)

  useEffect(() => {
    void api()
      .getLab()
      .then((l) => {
        setLab(l as LabResult | null)
        setLoaded(true)
      })
  }, [])

  const value = (r: LabRow, c: Condition, m: number) => r.scores[c]?.[m] ?? -1
  const rows = lab ? [...lab.rows].sort((a, b) => value(b, condition, sortBy) - value(a, condition, sortBy)) : []
  const best = rows.find((r) => r.scores[condition])
  const cond = CONDITIONS.find((c) => c.id === condition)!

  return (
    <div className="screen-inner">
      <div className="lab-head">
        <div>
          <h1 className="h1">Laboratuvar</h1>
          <p className="lede">
            Hangi model kombinasyonu zor koşullarda daha iyi gruplar? Her klasörün bir kişi olduğu etiketli bir veri
            setinde kombinasyonları çalıştır, sonuçları saflık, ARI ve NMI ile karşılaştır.
          </p>
        </div>
        {!setupOpen && (
          <button className="btn btn-primary" onClick={() => setSetupOpen(true)}>
            Yeni karşılaştırma
          </button>
        )}
      </div>

      {setupOpen && (
        <LabSetup
          onCancel={() => setSetupOpen(false)}
          onDone={(l) => {
            setLab(l)
            setSetupOpen(false)
          }}
        />
      )}

      {loaded && !lab && !setupOpen && (
        <div className="panel empty" style={{ marginTop: 22 }}>
          Henüz bir karşılaştırma yok. "Yeni karşılaştırma" ile etiketli bir veri seti seçerek başla.
        </div>
      )}

      {lab && (
        <>
          <div className="dataset">
            <span title={lab.dataset.root}>
              Veri seti <strong>{lab.dataset.root.split(/[\\/]/).filter(Boolean).pop()}</strong>
            </span>
            <span>
              <strong>{lab.dataset.people}</strong> kişi
            </span>
            <span>
              <strong>{lab.dataset.images.toLocaleString('tr-TR')}</strong> fotoğraf
            </span>
            <span>
              <strong>{lab.rows.length}</strong> kombinasyon
            </span>
            <span style={{ marginLeft: 'auto' }}>
              {new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(
                new Date(lab.createdAt)
              )}
            </span>
          </div>

          <div className="segmented" role="group" aria-label="Koşul">
            {CONDITIONS.map((c) => (
              <button key={c.id} aria-pressed={condition === c.id} onClick={() => setCondition(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <p className="muted small" style={{ margin: '0 0 0 4px' }}>
            {cond.note}
          </p>

          <div className="lab-grid">
            <div className="chart-card" style={{ padding: '6px 8px' }}>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>Kombinasyon</th>
                    {METRICS.map((m) => (
                      <th key={m.name} title={m.note} aria-sort={sortBy === m.idx ? 'descending' : 'none'}>
                        <button
                          className="btn btn-quiet"
                          style={{ padding: '2px 6px', marginLeft: -6, fontWeight: sortBy === m.idx ? 700 : 600 }}
                          onClick={() => setSortBy(m.idx)}
                        >
                          {m.name}
                          {sortBy === m.idx ? ' ↓' : ''}
                        </button>
                      </th>
                    ))}
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }} title="Tanıma modelinin 100 yüzü vektörleme süresi">
                      100 yüz
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const isBest = r === best
                    const s = r.scores[condition]
                    return (
                      <tr key={r.detector + r.recognizer + r.reducer} className={isBest ? 'best' : ''}>
                        <td>
                          <span className="combo">{combo(r)}</span>
                          {isBest && <span className="badge">En iyi</span>}
                          <span className="muted small" style={{ display: 'block' }}>
                            Boyut indirgeme: {reducerName(r.reducer)}
                            {r.found[condition] !== undefined && `, ${r.found[condition]} yüz`}
                          </span>
                        </td>
                        {METRICS.map((m) => (
                          <td key={m.name}>
                            {s ? (
                              <div className="metric">
                                <span style={{ fontWeight: sortBy === m.idx ? 650 : 400 }}>{s[m.idx].toFixed(2)}</span>
                                <div className="metric-track">
                                  <div className="metric-fill" style={{ width: `${Math.max(0, s[m.idx]) * 100}%` }} />
                                </div>
                              </div>
                            ) : (
                              <span className="muted">yetersiz yüz</span>
                            )}
                          </td>
                        ))}
                        <td style={{ textAlign: 'right' }} className="muted">
                          {r.secondsPer100.toFixed(1)} sn
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <Robustness rows={lab.rows} metric={sortBy} focus={best ? lab.rows.indexOf(best) : null} />
          </div>
        </>
      )}
    </div>
  )
}

function LabSetup({ onCancel, onDone }: { onCancel: () => void; onDone: (l: LabResult) => void }) {
  const [root, setRoot] = useState<string | null>(null)
  const [detectors, setDetectors] = useState<string[]>(['yunet', 'haar'])
  const [embedders, setEmbedders] = useState<string[]>(['arcface', 'sface', 'eigenfaces'])
  const [reducers, setReducers] = useState<string[]>(['none', 'pca'])
  const [jobId, setJobId] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; label: string }>({ done: 0, total: 1, label: '' })
  const [error, setError] = useState<string | null>(null)
  const [sample, setSample] = useState<string | null>(null)

  useEffect(() => {
    void api().sampleDataset().then(setSample)
  }, [])

  useJob(jobId, {
    progress: (p) => {
      const label =
        p['stage'] === 'pose'
          ? 'Yan dönük fotoğraflar belirleniyor'
          : p['stage'] === 'detect'
          ? `${detectorName(String(p['detector']))} ile yüzler aranıyor (${conditionName(p['condition'])})`
          : `${detectorName(String(p['detector']))} + ${recognizerName(String(p['embedder']))} vektörleri (${conditionName(p['condition'])})`
      setProgress({ done: Number(p['done']), total: Number(p['total']), label })
    },
    done: (p) => onDone(p['lab'] as LabResult),
    failed: (message) => {
      setJobId(null)
      setError(message === 'cancelled' ? null : message)
    }
  })

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  const combos = detectors.length * embedders.length * reducers.length

  async function start() {
    if (!root) return
    setError(null)
    setJobId(await api().startLab({ root, detectors, embedders, reducers }))
  }

  if (jobId) {
    return (
      <div className="panel" style={{ marginTop: 22 }} aria-live="polite">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center' }}>
          <div>
            <h2 className="h2">Karşılaştırma sürüyor</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {progress.label || 'Veri seti yükleniyor'}
            </p>
          </div>
          <button className="btn" onClick={() => void api().cancelJob(jobId)}>
            Durdur
          </button>
        </div>
        <div className="metric-track" style={{ marginTop: 16, height: 8 }}>
          <div className="metric-fill" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%`, background: 'var(--ink)' }} />
        </div>
      </div>
    )
  }

  return (
    <div className="panel" style={{ marginTop: 22 }}>
      <div className="field">
        <span className="label">Etiketli veri seti</span>
        <button className={`source-pick${root ? ' has-value' : ''}`} onClick={async () => setRoot((await api().pickSource('folder', 'Veri seti klasörünü seç')) ?? root)}>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="source-path" style={{ display: 'block' }}>
              {root ?? 'Bir klasör seç'}
            </span>
            <span className="hint">Her alt klasör bir kişi, içindeki fotoğraflar o kişinin. Kişi başına en fazla 12 fotoğraf, en fazla 40 kişi alınır.</span>
          </span>
          <span className="muted small">{root ? 'Değiştir' : 'Gözat'}</span>
        </button>
        {sample && root !== sample && (
          <button className="btn btn-quiet small" style={{ alignSelf: 'flex-start', marginLeft: -10 }} onClick={() => setRoot(sample)}>
            Örnek veri setini kullan (LFW alt kümesi)
          </button>
        )}
      </div>
      <CheckGroup label="Yüz tespit" options={DETECTORS} value={detectors} onToggle={(id) => toggle(detectors, setDetectors, id)} />
      <CheckGroup label="Yüz tanıma" options={RECOGNIZERS} value={embedders} onToggle={(id) => toggle(embedders, setEmbedders, id)} />
      <CheckGroup label="Boyut indirgeme" options={REDUCERS} value={reducers} onToggle={(id) => toggle(reducers, setReducers, id)} />
      {error && (
        <p role="alert" style={{ margin: '0 0 12px' }}>
          {error}
        </p>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span className="muted">{combos} kombinasyon, 4 koşulda</span>
        <span style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-quiet" onClick={onCancel}>
            Vazgeç
          </button>
          <button className="btn btn-primary" disabled={!root || combos === 0} onClick={start}>
            Karşılaştırmayı başlat
          </button>
        </span>
      </div>
    </div>
  )
}

function conditionName(id: unknown) {
  return CONDITIONS.find((c) => c.id === id)?.name.toLocaleLowerCase('tr-TR') ?? String(id)
}

function CheckGroup({
  label,
  options,
  value,
  onToggle
}: {
  label: string
  options: { id: string; name: string; note: string }[]
  value: string[]
  onToggle: (id: string) => void
}) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="choice-row" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map((o) => (
          <button key={o.id} className="choice" aria-pressed={value.includes(o.id)} onClick={() => onToggle(o.id)}>
            <strong>{o.name}</strong>
            <span>{o.note}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Her kombinasyonun koşullar boyunca nasıl değiştiğini gösteren çizgi grafiği. */
function Robustness({ rows, metric, focus }: { rows: LabRow[]; metric: 0 | 1 | 2; focus: number | null }) {
  const W = 360
  const H = 250
  const pad = { l: 34, r: 46, t: 26, b: 30 }
  const x = (i: number) => pad.l + (i / (CONDITIONS.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - Math.max(0, v)) * (H - pad.t - pad.b)
  const [hovered, setHover] = useState<number | null>(null)
  // Fare bir çizgide değilken tablodaki en iyi kombinasyon öne çıkar
  const hover = hovered ?? (focus !== null && focus >= 0 ? focus : null)
  const metricName = METRICS[metric].name

  return (
    <div className="chart-card">
      <h2 className="h2" style={{ fontSize: 15 }}>
        Zor koşullarda {metricName}
      </h2>
      <p className="muted small" style={{ margin: '4px 0 8px' }}>
        Çizgi ne kadar düz kalırsa kombinasyon o kadar dayanıklı. Bir çizginin üzerine gelince öne çıkar.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label={`Koşullara göre ${metricName}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line-soft)" />
            <text x={pad.l - 8} y={y(v) + 4} fontSize="11" textAnchor="end" fill="#79849A">
              {v.toFixed(2)}
            </text>
          </g>
        ))}
        {CONDITIONS.map((c, i) => (
          <text key={c.id} x={x(i)} y={H - 8} fontSize="11" textAnchor="middle" fill="#79849A">
            {c.name}
          </text>
        ))}
        {/* Vurgulanan çizgi en üstte çizilsin diye en sona alınır */}
        {rows.map((_, i) => i).sort((a, b) => Number(a === hover) - Number(b === hover)).map((ri) => {
          const r = rows[ri]
          const pts = CONDITIONS.flatMap((c, i) => (r.scores[c.id] ? [[x(i), y(r.scores[c.id]![metric]), i] as const] : []))
          const line = pts.map((p) => `${p[0]},${p[1]}`).join(' ')
          const on = hover === ri
          const dim = hovered !== null && !on
          return (
            <g key={ri} onMouseEnter={() => setHover(ri)} onMouseLeave={() => setHover(null)}>
              <polyline points={line} fill="none" stroke="transparent" strokeWidth="12" />
              <polyline
                points={line}
                fill="none"
                stroke={on ? '#18202E' : '#79849A'}
                strokeWidth="2"
                opacity={dim ? 0.2 : on ? 1 : 0.6}
                strokeLinejoin="round"
              />
              {on &&
                pts.map(([px, py, i]) => (
                  <g key={i}>
                    <circle cx={px} cy={py} r="4" fill="#18202E" stroke="#fff" strokeWidth="2" />
                    <text x={px} y={py - 10} fontSize="11" textAnchor="middle" fill="#18202E" fontWeight="600">
                      {r.scores[CONDITIONS[i].id]![metric].toFixed(2)}
                    </text>
                  </g>
                ))}
            </g>
          )
        })}
      </svg>
      <p className="small" style={{ margin: '6px 0 0', minHeight: 20 }}>
        {hover !== null ? (
          <strong>
            {hovered === null && 'En iyi: '}
            {combo(rows[hover])}, {reducerName(rows[hover].reducer)}
          </strong>
        ) : (
          <span className="muted">{rows.length} kombinasyon</span>
        )}
      </p>
    </div>
  )
}
