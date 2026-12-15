import { useState } from 'react'
import { CONDITIONS, LAB_ROWS, type Condition } from '@/data/mock'

const METRICS = [
  { idx: 0, name: 'Saflık', note: 'Her grupta tek bir kişinin yüzleri ne kadar baskın' },
  { idx: 1, name: 'ARI', note: 'Gruplama gerçek kişilerle ne kadar örtüşüyor (şansa göre düzeltilmiş)' },
  { idx: 2, name: 'NMI', note: 'Gruplar ile gerçek kişiler arasındaki ortak bilgi' }
] as const

export function Lab() {
  const [condition, setCondition] = useState<Condition>('normal')
  const [sortBy, setSortBy] = useState<0 | 1 | 2>(1)
  const rows = [...LAB_ROWS].sort((a, b) => b.scores[condition][sortBy] - a.scores[condition][sortBy])
  const best = rows[0]
  const cond = CONDITIONS.find((c) => c.id === condition)!

  return (
    <div className="screen-inner">
      <div className="lab-head">
        <div>
          <h1 className="h1">Laboratuvar</h1>
          <p className="lede">
            Hangi model kombinasyonu senin koşullarında daha iyi gruplar? Etiketli bir veri setinde tüm
            kombinasyonları çalıştırıp zor koşullar altında karşılaştır.
          </p>
        </div>
        <button className="btn btn-primary">Yeni karşılaştırma</button>
      </div>

      <div className="dataset">
        <span>
          Veri seti <strong>LFW alt kümesi</strong>
        </span>
        <span>
          <strong>40</strong> kişi
        </span>
        <span>
          <strong>1.200</strong> yüz
        </span>
        <span>
          <strong>{LAB_ROWS.length}</strong> kombinasyon
        </span>
        <span style={{ marginLeft: 'auto' }}>Örnek sonuçlar</span>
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
                <th style={{ textAlign: 'right' }}>100 yüz</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isBest = r === best
                return (
                  <tr key={r.detector + r.recognizer + r.reducer} className={isBest ? 'best' : ''}>
                    <td>
                      <span className="combo">
                        {r.detector} + {r.recognizer}
                      </span>
                      {isBest && <span className="badge">En iyi</span>}
                      <span className="muted small" style={{ display: 'block' }}>
                        Boyut indirgeme: {r.reducer}
                      </span>
                    </td>
                    {METRICS.map((m) => (
                      <td key={m.name}>
                        <div className="metric">
                          <span style={{ fontWeight: sortBy === m.idx ? 650 : 400 }}>{r.scores[condition][m.idx].toFixed(2)}</span>
                          <div className="metric-track">
                            <div className="metric-fill" style={{ width: `${r.scores[condition][m.idx] * 100}%` }} />
                          </div>
                        </div>
                      </td>
                    ))}
                    <td style={{ textAlign: 'right' }} className="muted">
                      {r.secondsPer100} sn
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <Robustness metric={sortBy} />
      </div>
    </div>
  )
}

/** Her kombinasyonun koşullar boyunca nasıl düştüğünü gösteren çizgi grafiği. */
function Robustness({ metric }: { metric: 0 | 1 | 2 }) {
  const W = 360
  const H = 250
  const pad = { l: 34, r: 46, t: 14, b: 30 }
  const x = (i: number) => pad.l + (i / (CONDITIONS.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - v) * (H - pad.t - pad.b)
  const [hover, setHover] = useState<number | null>(null)
  const metricName = METRICS[metric].name

  return (
    <div className="chart-card">
      <h2 className="h2" style={{ fontSize: 15 }}>
        Zor koşullarda {metricName}
      </h2>
      <p className="muted small" style={{ margin: '4px 0 8px' }}>
        Çizgi ne kadar düz kalırsa model o kadar dayanıklı. Bir çizginin üzerine gelince öne çıkar.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label={`Koşullara göre ${metricName}`}>
        {[0.25, 0.5, 0.75, 1].map((v) => (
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
        {LAB_ROWS.map((r, ri) => {
          const pts = CONDITIONS.map((c, i) => [x(i), y(r.scores[c.id][metric])] as const)
          const on = hover === ri
          const dim = hover !== null && !on
          return (
            <g
              key={ri}
              onMouseEnter={() => setHover(ri)}
              onMouseLeave={() => setHover(null)}
              style={{ cursor: 'default' }}
            >
              <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="transparent" strokeWidth="12" />
              <polyline
                points={pts.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke={on ? '#18202E' : '#79849A'}
                strokeWidth="2"
                opacity={dim ? 0.2 : on ? 1 : 0.6}
                strokeLinejoin="round"
              />
              {on &&
                pts.map(([px, py], i) => (
                  <g key={i}>
                    <circle cx={px} cy={py} r="4" fill="#18202E" stroke="#fff" strokeWidth="2" />
                    <text x={px} y={py - 10} fontSize="11" textAnchor="middle" fill="#18202E" fontWeight="600">
                      {r.scores[CONDITIONS[i].id][metric].toFixed(2)}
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
            {LAB_ROWS[hover].detector} + {LAB_ROWS[hover].recognizer}, {LAB_ROWS[hover].reducer}
          </strong>
        ) : (
          <span className="muted">{LAB_ROWS.length} kombinasyon</span>
        )}
      </p>
    </div>
  )
}
