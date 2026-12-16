// Oturum sonuçlarını ve son laboratuvar karşılaştırmasını kullanıcı veri klasöründe saklar.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'

const root = () => join(app.getPath('userData'), 'facet-data')
const sessionsDir = () => join(root(), 'sessions')

async function ensure(): Promise<void> {
  await mkdir(sessionsDir(), { recursive: true })
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '')

export async function saveSession(session: Record<string, unknown> & { id: string }): Promise<void> {
  await ensure()
  await writeFile(join(sessionsDir(), `${safeId(session.id)}.json`), JSON.stringify(session), 'utf8')
}

export async function getSession(id: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(join(sessionsDir(), `${safeId(id)}.json`), 'utf8'))
  } catch {
    return null
  }
}

/** Liste için ağır alanlar (küçük resimler, harita) çıkarılır. */
export async function listSessions(): Promise<unknown[]> {
  await ensure()
  const files = (await readdir(sessionsDir())).filter((f) => f.endsWith('.json'))
  const out: Record<string, unknown>[] = []
  for (const f of files) {
    try {
      const s = JSON.parse(await readFile(join(sessionsDir(), f), 'utf8'))
      const { people, map, unmatchedThumbs, review, ...summary } = s
      void map
      void unmatchedThumbs
      void review
      out.push({ ...summary, cover: (people ?? []).slice(0, 4).map((p: { thumbs: string[] }) => p.thumbs[0]) })
    } catch {
      // Bozuk dosya: listede gösterilmez.
    }
  }
  return out.sort((a, b) => String(b['createdAt']).localeCompare(String(a['createdAt'])))
}

export async function deleteSession(id: string): Promise<void> {
  await rm(join(sessionsDir(), `${safeId(id)}.json`), { force: true })
}

export async function saveLab(result: unknown): Promise<void> {
  await mkdir(root(), { recursive: true })
  await writeFile(join(root(), 'lab.json'), JSON.stringify(result), 'utf8')
}

export async function getLab(): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(join(root(), 'lab.json'), 'utf8'))
  } catch {
    return null
  }
}
