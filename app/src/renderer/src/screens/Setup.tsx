import { useState } from 'react'
import { Icon } from '@/components/Icon'
import { api } from '@/data/api'
import { DETECTORS, RECOGNIZERS, REDUCERS, REVIEW_ZONES, purposeInfo } from '@/data/catalog'
import type { PipelineSettings, Purpose } from '@/data/types'

interface Props {
  purpose: Purpose
  onBack: () => void
  onRun: (input: { name: string; source: string; settings: PipelineSettings }) => void
}

export function Setup({ purpose, onBack, onRun }: Props) {
  const info = purposeInfo(purpose)
  const [source, setSource] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [settings, setSettings] = useState<PipelineSettings>(info.defaults)
  const [advanced, setAdvanced] = useState(false)
  const zone = REVIEW_ZONES[settings.recognizer]

  const set = <K extends keyof PipelineSettings>(key: K, value: PipelineSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }))

  async function pick() {
    const picked = await api().pickSource(info.sourceKind)
    if (picked) {
      setSource(picked)
      if (!name) setName(picked.split(/[\\/]/).filter(Boolean).pop()?.replace(/\.[^.]+$/, '') ?? '')
    }
  }

  const isDefault = JSON.stringify(settings) === JSON.stringify(info.defaults)
  const label = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name

  return (
    <div className="screen-inner">
      <button className="btn btn-quiet back" onClick={onBack}>
        <Icon name="back" size={16} /> Amaçlar
      </button>
      <h1 className="h1">{info.title}</h1>
      <p className="lede">{info.summary}</p>

      <div className="setup">
        <div className="panel">
          <div className="field">
            <span className="label">{info.sourceLabel}</span>
            <button className={`source-pick${source ? ' has-value' : ''}`} onClick={pick}>
              <span className="recent-icon">
                <Icon name={info.sourceKind === 'video' ? 'video' : 'folder'} />
              </span>
              <span style={{ minWidth: 0, flex: 1 }}>
                {source ? (
                  <span className="source-path" style={{ display: 'block' }} title={source}>
                    {source}
                  </span>
                ) : (
                  <span style={{ display: 'block', fontWeight: 550 }}>
                    {info.sourceKind === 'video' ? 'Bir video dosyası seç' : 'Bir klasör seç'}
                  </span>
                )}
                <span className="hint">
                  {info.sourceKind === 'video' ? 'MP4, MOV, AVI, MKV ya da WEBM' : 'Alt klasörler de taranır. JPG, PNG, BMP, WEBP, TIFF'}
                </span>
              </span>
              <span className="muted small">{source ? 'Değiştir' : 'Gözat'}</span>
            </button>
          </div>

          <div className="field">
            <label htmlFor="session-name">Oturum adı</label>
            <input
              id="session-name"
              className="text-input"
              value={name}
              placeholder={purpose === 'video' ? 'ör. Giriş kamerası, 3 Aralık' : 'ör. Bahar şenliği 2025'}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span className="label">Ayarlar</span>
              {!isDefault && (
                <button className="btn btn-quiet small" style={{ padding: '4px 10px' }} onClick={() => setSettings(info.defaults)}>
                  Önerilen ayarlara dön
                </button>
              )}
            </div>
            <span className="hint">
              Bu amaç için önerilen ayarlar seçili. Çoğu durumda değiştirmen gerekmez.
            </span>
            <button className="btn advanced-toggle" style={{ alignSelf: 'flex-start' }} onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced}>
              {advanced ? 'Ayarları gizle' : 'Ayarları değiştir'}
            </button>
          </div>

          {advanced && (
            <>
              <ChoiceField
                label="Yüz tespit modeli"
                options={DETECTORS}
                value={settings.detector}
                onChange={(v) => set('detector', v)}
              />
              <ChoiceField
                label="Yüz tanıma modeli"
                options={RECOGNIZERS}
                value={settings.recognizer}
                onChange={(v) => set('recognizer', v)}
              />
              <ChoiceField
                label="Boyut indirgeme"
                options={REDUCERS}
                value={settings.reducer}
                onChange={(v) => set('reducer', v)}
              />
              <SliderField
                id="min-cluster"
                label="Bir kişi için en az yüz"
                hint="Daha az yüzü olanlar eşleşmeyen yüzlere düşer. Büyütmek yanlış birleşmeleri azaltır."
                min={2}
                max={20}
                step={1}
                value={settings.minClusterSize}
                onChange={(v) => set('minClusterSize', v)}
              />
              <SliderField
                id="min-samples"
                label="Temkin düzeyi"
                hint="HDBSCAN min_samples. Yükseldikçe emin olunmayan yüzler gruplara katılmaz."
                min={1}
                max={10}
                step={1}
                value={settings.minSamples}
                onChange={(v) => set('minSamples', v)}
              />
              <SliderField
                id="quality"
                label="Kalite eşiği"
                hint="Bulanıklık, boyut ve parlaklıktan hesaplanan puan. Altındaki yüzler gruplamaya alınmaz."
                min={0}
                max={1}
                step={0.05}
                value={settings.qualityThreshold}
                format={(v) => v.toFixed(2)}
                onChange={(v) => set('qualityThreshold', v)}
              />
              {purpose === 'video' && (
                <SliderField
                  id="fps"
                  label="Saniyede incelenen kare"
                  hint="Artırmak kısa görünmeleri yakalar ama süreyi uzatır."
                  min={1}
                  max={10}
                  step={1}
                  value={settings.framesPerSecond}
                  onChange={(v) => set('framesPerSecond', v)}
                />
              )}
              <div className="field">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={settings.lightCorrection}
                    onChange={(e) => set('lightCorrection', e.target.checked)}
                  />
                  <span>
                    <span className="label">Aydınlatmayı düzelt</span>
                    <span className="hint" style={{ display: 'block' }}>
                      Karanlık ya da ters ışıklı karelerde yüz bulmayı kolaylaştırır (CLAHE).
                    </span>
                  </span>
                </label>
              </div>
              <div className="field">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={settings.thresholdStep !== false}
                    onChange={(e) => set('thresholdStep', e.target.checked)}
                  />
                  <span>
                    <span className="label">Benzerlik eşiğiyle düzelt</span>
                    <span className="hint" style={{ display: 'block' }}>
                      {zone
                        ? `HDBSCAN'den sonra ${label(RECOGNIZERS, settings.recognizer)} benzerliğine bakılır: ${fmtZone(zone[1])} ve üstü aynı kişi sayılır, ${fmtZone(zone[0])} altı farklı kişi, arası sana sorulur. Az fotoğraflı kişilerin kaybolmasını önler.`
                        : 'Bu tanıma modeli için ölçülmüş bir eşik yok; adım çalışmaz.'}
                    </span>
                  </span>
                </label>
              </div>
            </>
          )}
        </div>

        <aside className="panel">
          <h2 className="h2">Ne elde edeceksin</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {info.outcome}
          </p>
          <ul className="summary-list">
            <li>
              <span>Yüz tespiti</span>
              <span>{label(DETECTORS, settings.detector)}</span>
            </li>
            <li>
              <span>Yüz tanıma</span>
              <span>{label(RECOGNIZERS, settings.recognizer)}</span>
            </li>
            <li>
              <span>Boyut indirgeme</span>
              <span>{label(REDUCERS, settings.reducer)}</span>
            </li>
            <li>
              <span>Kişi için en az</span>
              <span>{settings.minClusterSize} yüz</span>
            </li>
            <li>
              <span>Kalite eşiği</span>
              <span>{settings.qualityThreshold.toFixed(2)}</span>
            </li>
            <li>
              <span>Yeni kişi kuralı</span>
              <span>
                {settings.thresholdStep !== false && zone
                  ? `${fmtZone(zone[0])} altı yeni, ${fmtZone(zone[1])} üstü aynı`
                  : 'Yalnızca HDBSCAN'}
              </span>
            </li>
          </ul>
          <button
            className="btn btn-primary start-btn"
            disabled={!source}
            onClick={() => source && onRun({ name: name.trim() || 'Adsız oturum', source, settings })}
          >
            Gruplamayı başlat
          </button>
          {!source && (
            <p className="muted small" style={{ margin: '10px 0 0', textAlign: 'center' }}>
              Başlamak için önce {info.sourceKind === 'video' ? 'bir video' : 'bir klasör'} seç.
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}

const fmtZone = (x: number) => x.toFixed(2).replace('.', ',')

function ChoiceField<T extends string>({
  label,
  options,
  value,
  onChange
}: {
  label: string
  options: { id: T; name: string; note: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="choice-row" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map((o) => (
          <button key={o.id} className="choice" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
            <strong>{o.name}</strong>
            <span>{o.note}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function SliderField({
  id,
  label,
  hint,
  min,
  max,
  step,
  value,
  format = String,
  onChange
}: {
  id: string
  label: string
  hint: string
  min: number
  max: number
  step: number
  value: number
  format?: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="slider-row">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <output htmlFor={id}>{format(value)}</output>
      </div>
      <span className="hint">{hint}</span>
    </div>
  )
}
