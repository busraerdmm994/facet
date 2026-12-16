import { FaceGlyph } from '@/components/FaceGlyph'
import { Icon } from '@/components/Icon'
import { PERSON_COLORS, PURPOSES, purposeInfo } from '@/data/catalog'
import type { Purpose, SessionSummary } from '@/data/types'

interface Props {
  sessions: SessionSummary[]
  onStart: (purpose: Purpose) => void
  onOpen: (session: SessionSummary) => void
}

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

export function Home({ sessions, onStart, onOpen }: Props) {
  return (
    <div className="screen-inner">
      <header className="home-head">
        <div>
          <h1 className="display">Bugün kimleri bulalım?</h1>
          <p className="lede">
            Fotoğraflarını ya da videonu ver, Facet içindeki yüzleri kimseyi önceden tanıtmana gerek kalmadan kişi kişi
            ayırsın. Her şey bu bilgisayarda kalır.
          </p>
        </div>
      </header>

      <div className="purposes">
        {PURPOSES.map((p) => (
          <button key={p.id} className="purpose" onClick={() => onStart(p.id)}>
            <div className="purpose-art">
              <PurposeArt purpose={p.id} />
            </div>
            <div className="purpose-body">
              <h2 className="h2">{p.title}</h2>
              <p>{p.summary}</p>
              <span className="purpose-go">{p.sourceKind === 'video' ? 'Video seç' : 'Klasör seç'}</span>
            </div>
          </button>
        ))}
      </div>

      <section className="recent" aria-labelledby="recent-title">
        <h2 className="h2" id="recent-title">
          Son oturumlar
        </h2>
        {sessions.length === 0 ? (
          <p className="muted">Henüz bir oturum yok. Yukarıdan bir amaç seçerek başla.</p>
        ) : (
          <div className="recent-list">
            {sessions.map((s) => (
              <button key={s.id} className="recent-row" onClick={() => onOpen(s)}>
                {s.cover.length > 0 ? (
                  <span className="recent-cover" aria-hidden>
                    {s.cover.slice(0, 3).map((src) => (
                      <img key={src.slice(-24)} src={src} alt="" />
                    ))}
                  </span>
                ) : (
                  <span className="recent-icon">
                    <Icon name={s.purpose === 'video' ? 'video' : s.purpose === 'count' ? 'people' : 'folder'} />
                  </span>
                )}
                <span>
                  <strong>{s.name}</strong>
                  <span className="muted small" style={{ display: 'block' }}>
                    {purposeInfo(s.purpose).title}
                  </span>
                </span>
                <span>
                  <strong>{s.personCount}</strong> kişi
                </span>
                <span className="muted">
                  {s.purpose === 'video'
                    ? `${Math.max(1, Math.round((s.durationSec ?? 0) / 60))} dakikalık kayıt`
                    : `${s.photoCount.toLocaleString('tr-TR')} fotoğraf`}
                </span>
                <span className="muted small">{dateFmt.format(new Date(s.createdAt))}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

/** Her amacın kartındaki küçük çizim; ne elde edileceğini gösterir. */
function PurposeArt({ purpose }: { purpose: Purpose }) {
  if (purpose === 'archive') {
    // Karışık bir yığın, üç düzenli kişi sütununa ayrılıyor.
    return (
      <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
        <div style={{ position: 'relative', width: 74, height: 86 }}>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                inset: 0,
                transform: `rotate(${(i - 1) * 8}deg) translate(${(i - 1) * 6}px, ${i * -2}px)`,
                background: '#fff',
                padding: 4,
                borderRadius: 6,
                boxShadow: '0 1px 0 #d3dae3, 0 0 0 1px #e2e7ee'
              }}
            >
              <FaceGlyph seed={11 + i * 7} identity={300 + i} />
            </div>
          ))}
        </div>
        <svg width="34" height="20" viewBox="0 0 34 20" aria-hidden>
          <path d="M2 10h28M24 4l6 6-6 6" fill="none" stroke="#79849A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div style={{ display: 'flex', gap: 6 }}>
          {[0, 1, 2].map((c) => (
            <div key={c} style={{ display: 'grid', gap: 4, width: 34 }}>
              {[0, 1, 2].map((k) => (
                <div key={k} style={{ height: 38 }}>
                  <FaceGlyph seed={c * 50 + k} identity={300 + c} tint={PERSON_COLORS[c]} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }
  if (purpose === 'count') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 26px)', gap: 4 }}>
          {Array.from({ length: 15 }, (_, i) => (
            <div key={i} style={{ height: 30 }}>
              <FaceGlyph seed={900 + i} identity={500 + (i % 11)} />
            </div>
          ))}
        </div>
        <div>
          <div style={{ fontSize: 54, fontWeight: 750, letterSpacing: '-0.05em', lineHeight: 0.9 }}>11</div>
          <div className="muted">farklı kişi</div>
        </div>
      </div>
    )
  }
  // Video: film şeridi ve altında kişi başına görünme çubukları.
  const rows: [number, number][][] = [
    [
      [4, 34],
      [62, 92]
    ],
    [[22, 70]],
    [
      [0, 14],
      [44, 58],
      [80, 100]
    ]
  ]
  return (
    <div style={{ width: 250 }}>
      <div style={{ display: 'flex', gap: 3, background: '#18202E', padding: '6px 6px', borderRadius: 6 }}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} style={{ flex: 1, height: 34, background: '#fff', borderRadius: 2, overflow: 'hidden' }}>
            <FaceGlyph seed={70 + i} identity={300 + (i % 3)} />
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gap: 7, marginTop: 14 }}>
        {rows.map((segs, r) => (
          <div key={r} style={{ position: 'relative', height: 8, background: '#e2e7ee', borderRadius: 4 }}>
            {segs.map(([a, b]) => (
              <div
                key={a}
                style={{
                  position: 'absolute',
                  left: `${a}%`,
                  width: `${b - a}%`,
                  top: 0,
                  bottom: 0,
                  borderRadius: 4,
                  background: PERSON_COLORS[r]
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
