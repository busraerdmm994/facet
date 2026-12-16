// Kontrol sorularının cevaplarını oturuma uygular. Hepsi saf fonksiyon: yeni bir oturum döner.
import type { Person, ReviewQuestion, Session } from './types'

/** Birleştirilen kişilerin kimliği, birleştikleri kişinin kimliğine yönlenir. */
export function resolveId(session: Session, id: string): string {
  const aliases = session.aliases ?? {}
  let cur = id
  for (let guard = 0; aliases[cur] && guard < 100; guard++) cur = aliases[cur]
  return cur
}

export const findPerson = (session: Session, id: string): Person | undefined =>
  session.people.find((p) => p.id === resolveId(session, id))

/** Seçilen kişileri ilkinde toplar. Harita noktaları yeni sıraya taşınır. */
export function mergePeople(session: Session, ids: string[]): Session {
  const people = session.people
  const [keepId, ...rest] = ids.map((id) => resolveId(session, id)).filter((id, i, a) => a.indexOf(id) === i)
  const keep = people.find((p) => p.id === keepId)
  if (!keep || rest.length === 0) return session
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
  const remap = new Map<number, number>()
  people.forEach((p, i) => {
    const target = rest.includes(p.id) ? keepId : p.id
    remap.set(i, next.findIndex((q) => q.id === target))
  })
  const map = session.map.map((pt) => (pt.p < 0 ? pt : { ...pt, p: remap.get(pt.p) ?? pt.p }))
  const aliases = { ...(session.aliases ?? {}) }
  for (const id of rest) aliases[id] = keepId
  return { ...session, people: next, map, aliases }
}

/** Bir yüzü kişisinden çıkarıp eşleşmeyen yüzlere taşır. */
export function removeFace(session: Session, q: ReviewQuestion): Session {
  const id = resolveId(session, q.person ?? "")
  const idx = session.people.findIndex((p) => p.id === id)
  if (idx < 0 || !q.thumb) return session
  const people = session.people.map((p, i) => {
    if (i !== idx) return p
    const at = p.thumbs.indexOf(q.thumb!)
    return {
      ...p,
      faceCount: Math.max(1, p.faceCount - 1),
      thumbs: at >= 0 ? p.thumbs.filter((_, k) => k !== at) : p.thumbs,
      sources: q.soleFaceFromSource ? p.sources.filter((s) => s !== q.source) : p.sources
    }
  })
  const map = session.map.map((pt, k) => (k === q.mapIndex ? { ...pt, p: -1 } : pt))
  return {
    ...session,
    people,
    map,
    unmatchedCount: session.unmatchedCount + 1,
    unmatchedThumbs: [...session.unmatchedThumbs, q.thumb].slice(0, 48)
  }
}

/** Bir yüzü bir kişiye ekler. Yüz eşleşmeyenlerdense oradan düşülür. */
export function addFace(session: Session, q: ReviewQuestion, personId: string, fromUnmatched: boolean): Session {
  const id = resolveId(session, personId)
  const idx = session.people.findIndex((p) => p.id === id)
  if (idx < 0 || !q.thumb) return session
  const pad = 0.5 / Math.max(1, session.settings.framesPerSecond)
  const people = session.people.map((p, i) => {
    if (i !== idx) return p
    const appearances =
      session.purpose === 'video' && q.time != null
        ? [...p.appearances, [Math.max(0, q.time - pad), q.time + pad] as [number, number]].sort((a, b) => a[0] - b[0])
        : p.appearances
    return {
      ...p,
      faceCount: p.faceCount + 1,
      thumbs: p.thumbs.length < 24 ? [...p.thumbs, q.thumb!] : p.thumbs,
      sources: q.source && !p.sources.includes(q.source) ? [...p.sources, q.source].sort() : p.sources,
      appearances
    }
  })
  const map = session.map.map((pt, k) => (k === q.mapIndex ? { ...pt, p: idx } : pt))
  if (!fromUnmatched) return { ...session, people, map }
  const at = session.unmatchedThumbs.indexOf(q.thumb)
  return {
    ...session,
    people,
    map,
    unmatchedCount: Math.max(0, session.unmatchedCount - 1),
    unmatchedThumbs: at >= 0 ? session.unmatchedThumbs.filter((_, k) => k !== at) : session.unmatchedThumbs
  }
}

/** Eşleşmeyen yüzlerden yeni bir kişi açar ("Bu yüzler aynı kişi mi?" sorusuna evet). */
export function createPerson(session: Session, q: ReviewQuestion): Session {
  const members = q.members ?? []
  if (members.length === 0) return session
  const pad = 0.5 / Math.max(1, session.settings.framesPerSecond)
  const used = new Set(session.people.map((p, i) => p.colorIndex ?? i))
  let colorIndex = 0
  while (used.has(colorIndex)) colorIndex++
  const person: Person = {
    id: `n${q.id}`,
    name: null,
    colorIndex,
    faceCount: q.size ?? members.length,
    thumbs: members.slice(0, 24).map((m) => m.thumb),
    sources: [...new Set(members.map((m) => m.source))].sort(),
    appearances:
      session.purpose === 'video'
        ? members
            .filter((m) => m.time != null)
            .map((m) => [Math.max(0, m.time! - pad), m.time! + pad] as [number, number])
            .sort((a, b) => a[0] - b[0])
        : []
  }
  const index = session.people.length
  const mapIdx = new Set(members.map((m) => m.mapIndex).filter((k): k is number => k != null))
  const thumbs = new Set(members.map((m) => m.thumb))
  const removed = session.unmatchedThumbs.filter((t) => thumbs.has(t)).length
  return {
    ...session,
    people: [...session.people, person],
    map: session.map.map((pt, k) => (mapIdx.has(k) ? { ...pt, p: index } : pt)),
    unmatchedCount: Math.max(0, session.unmatchedCount - person.faceCount),
    unmatchedThumbs: removed ? session.unmatchedThumbs.filter((t) => !thumbs.has(t)) : session.unmatchedThumbs
  }
}

/** Hâlâ geçerli olan (kişileri duran, iki tarafı aynı kişiye dönmemiş) cevaplanmamış sorular. */
export function openQuestions(session: Session): ReviewQuestion[] {
  const done = new Set(session.reviewDone ?? [])
  return (session.review ?? []).filter((q) => {
    if (done.has(q.id)) return false
    if (q.kind === 'pair') {
      const a = findPerson(session, q.a!)
      const b = findPerson(session, q.b!)
      return Boolean(a && b && a.id !== b.id)
    }
    if (q.kind === 'group') return (q.members?.length ?? 0) > 0
    return Boolean(findPerson(session, q.person!))
  })
}
