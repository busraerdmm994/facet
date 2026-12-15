import { motion } from 'framer-motion'
import { OTHER_COLOR, STAGES } from '@/data/catalog'
import type { Person } from '@/data/types'

interface Props {
  /** 0..STAGES.length; tam sayı kısmı etkin aşama. */
  stage: number
  people: Person[]
  done: boolean
}

const W = 960
const H = 420
const MID = H / 2
const ENTRY_X = 450
const EXIT_X = 510
const LANE_END = 810

const INPUT_LANES = [-26, -12, 0, 12, 26]

/**
 * Pipeline'ın görsel özeti: yüzler soldan tek bir ışın olarak girer, prizmadan geçer
 * ve kümeleme aşamasında kişi kişi renklere ayrılır.
 */
export function Prism({ stage, people, done }: Props) {
  const stageIdx = Math.min(Math.floor(stage), STAGES.length - 1)
  const clustering = stageIdx >= STAGES.length - 1
  const filtering = stageIdx >= 3

  const shown = people.slice(0, 8)
  const rest = people.slice(8)
  const lanes = [
    ...shown.map((p, i) => ({ key: p.id, color: p.color, label: p.name ?? `Kişi ${i + 1}`, count: p.faceCount })),
    ...(rest.length
      ? [{ key: 'other', color: OTHER_COLOR, label: `${rest.length} kişi daha`, count: rest.reduce((a, p) => a + p.faceCount, 0) }]
      : [])
  ]
  const span = Math.min(320, lanes.length * 44)
  const laneY = (i: number) => (lanes.length === 1 ? MID : MID - span / 2 + (span / (lanes.length - 1)) * i)
  const lanePath = (i: number) => {
    const y = laneY(i)
    return `M${EXIT_X} ${MID} C ${EXIT_X + 120} ${MID}, ${LANE_END - 170} ${y}, ${LANE_END} ${y}`
  }
  const speed = done ? 3.6 : 2.2

  return (
    <svg className="prism-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Yüzlerin kişilere ayrılma akışı">
      <defs>
        <linearGradient id="prism-fill" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#F7F9FB" />
          <stop offset="1" stopColor="#DCE3EC" />
        </linearGradient>
      </defs>

      {/* Giriş ışını */}
      {INPUT_LANES.map((dy) => (
        <path
          key={dy}
          id={`in-${dy}`}
          d={`M 30 ${MID + dy * 2.4} C 220 ${MID + dy * 2.4}, 330 ${MID + dy * 0.4}, ${ENTRY_X} ${MID + dy * 0.15}`}
          fill="none"
          stroke="var(--beam)"
          strokeWidth="1"
        />
      ))}
      {INPUT_LANES.flatMap((dy, li) =>
        [0, 1, 2].map((k) => (
          <circle key={`${dy}-${k}`} r="4.5" fill="#4C5668" opacity="0.8">
            <animateMotion dur={`${speed}s`} begin={`${-(k * speed) / 3 - li * 0.37}s`} repeatCount="indefinite">
              <mpath href={`#in-${dy}`} />
            </animateMotion>
          </circle>
        ))
      )}

      {/* Kalite filtresinde elenen yüzler aşağı düşer */}
      {filtering && (
        <g opacity="0.7">
          <path id="drop" d="M 532 300 C 548 330, 572 362, 600 392" fill="none" stroke="var(--line)" strokeDasharray="3 4" />
          {[0, 1].map((k) => (
            <circle key={k} r="3.5" fill="none" stroke="#79849A" strokeWidth="1.4">
              <animateMotion dur="2.6s" begin={`${-k * 1.3}s`} repeatCount="indefinite">
                <mpath href="#drop" />
              </animateMotion>
            </circle>
          ))}
          <text x="610" y="396" fontSize="12" fill="#79849A">
            elenen yüzler
          </text>
        </g>
      )}

      {/* Çıkış: kümelemeden önce tek ışın, sonra kişilere ayrılan şeritler */}
      {!clustering && (
        <g>
          <path id="out-single" d={`M ${EXIT_X} ${MID} L ${LANE_END} ${MID}`} stroke="var(--beam)" strokeWidth="1" />
          {[0, 1, 2, 3].map((k) => (
            <circle key={k} r="4.5" fill="#4C5668" opacity="0.5">
              <animateMotion dur={`${speed}s`} begin={`${-(k * speed) / 4}s`} repeatCount="indefinite">
                <mpath href="#out-single" />
              </animateMotion>
            </circle>
          ))}
        </g>
      )}

      {clustering &&
        lanes.map((lane, i) => (
          <g key={lane.key}>
            <motion.path
              id={`lane-${i}`}
              d={lanePath(i)}
              fill="none"
              stroke={lane.color}
              strokeWidth="2"
              strokeOpacity="0.35"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: i * 0.06, ease: [0.2, 0.7, 0.2, 1] }}
            />
            {[0, 1, 2].map((k) => (
              <circle key={k} r="4.5" fill={lane.color} stroke="#fff" strokeWidth="1.5">
                <animateMotion dur={`${speed + 0.4}s`} begin={`${-(k * (speed + 0.4)) / 3 - i * 0.21}s`} repeatCount="indefinite">
                  <mpath href={`#lane-${i}`} />
                </animateMotion>
              </circle>
            ))}
            <motion.g initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.06 }}>
              <circle cx={LANE_END + 12} cy={laneY(i)} r="9" fill={lane.color} stroke="#fff" strokeWidth="2" />
              <text x={LANE_END + 30} y={laneY(i) + 4.5} fontSize="13" fontWeight="600" fill="#18202E">
                {lane.label}
              </text>
              <text x={W - 4} y={laneY(i) + 4.5} fontSize="12.5" fill="#79849A" textAnchor="end">
                {lane.count}
              </text>
            </motion.g>
          </g>
        ))}

      {/* Prizma */}
      <path
        d={`M 480 112 L 552 304 L 408 304 Z`}
        fill="url(#prism-fill)"
        stroke="#18202E"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <text x="480" y="334" textAnchor="middle" fontSize="13" fontWeight="600" fill="#18202E">
        {done ? 'Tamamlandı' : STAGES[stageIdx].title}
      </text>
      <text x="480" y="352" textAnchor="middle" fontSize="12" fill="#79849A">
        {done ? 'Kişiler hazır' : STAGES[stageIdx].detail}
      </text>
    </svg>
  )
}
