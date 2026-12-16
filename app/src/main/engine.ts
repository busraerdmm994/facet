// Python motor sürecini başlatır ve onunla JSON satırları üzerinden konuşur.
import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app } from 'electron'

export interface EngineEvent {
  id: string | null
  type: 'ready' | 'progress' | 'result' | 'error' | 'cancelled'
  [key: string]: unknown
}

type Listener = (ev: EngineEvent) => void

export function engineDir(): string {
  return process.env['FACET_ENGINE'] ?? resolve(app.getAppPath(), '..', 'engine')
}

function pythonPath(): string {
  if (process.env['FACET_PYTHON']) return process.env['FACET_PYTHON']
  const venv = join(engineDir(), '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  return existsSync(venv) ? venv : 'python'
}

export class Engine {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private listeners = new Set<Listener>()
  private seq = 0
  private stderrTail: string[] = []

  onEvent(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private ensure(): ChildProcessWithoutNullStreams {
    if (this.proc) return this.proc
    const proc = spawn(pythonPath(), ['-u', '-m', 'facet_engine.server'], {
      cwd: engineDir(),
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      windowsHide: true
    })
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      let nl: number
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim()
        this.buffer = this.buffer.slice(nl + 1)
        if (!line) continue
        try {
          this.emit(JSON.parse(line) as EngineEvent)
        } catch {
          // Protokol dışı satır: yok sayılır.
        }
      }
    })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk: string) => {
      this.stderrTail.push(...chunk.split('\n').filter(Boolean))
      this.stderrTail = this.stderrTail.slice(-30)
    })
    const fail = (message: string) => {
      this.proc = null
      this.emit({ id: null, type: 'error', message, fatal: true })
    }
    proc.on('error', (err) => fail(`Yüz işleme motoru başlatılamadı: ${err.message}`))
    proc.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        const tail = this.stderrTail.slice(-3).join(' | ')
        fail(`Yüz işleme motoru beklenmedik şekilde kapandı (kod ${code}). ${tail}`)
      } else {
        this.proc = null
      }
    })
    this.proc = proc
    return proc
  }

  private emit(ev: EngineEvent): void {
    for (const fn of this.listeners) fn(ev)
  }

  send(cmd: Record<string, unknown>): string {
    const id = `j${Date.now().toString(36)}${(this.seq++).toString(36)}`
    this.ensure().stdin.write(JSON.stringify({ id, ...cmd }) + '\n')
    return id
  }

  /** Tek sonuç bekleyen komutlar için: sonucu ya da hatayı döner, ara olayları onProgress'e iletir. */
  request<T>(cmd: Record<string, unknown>, onProgress?: (ev: EngineEvent) => void): { id: string; done: Promise<T> } {
    let id = ''
    const done = new Promise<T>((resolvePromise, reject) => {
      const off = this.onEvent((ev) => {
        if (ev.id === null && ev.type === 'error' && ev['fatal']) {
          off()
          reject(new Error(String(ev['message'])))
          return
        }
        if (ev.id !== id) return
        if (ev.type === 'progress') onProgress?.(ev)
        else if (ev.type === 'result') {
          off()
          resolvePromise(ev['result'] as T)
        } else if (ev.type === 'error') {
          off()
          reject(new Error(String(ev['message'])))
        } else if (ev.type === 'cancelled') {
          off()
          reject(new Error('cancelled'))
        }
      })
      id = this.send(cmd)
    })
    return { id, done }
  }

  cancel(target: string): void {
    this.proc?.stdin.write(JSON.stringify({ cmd: 'cancel', target }) + '\n')
  }

  stop(): void {
    this.proc?.stdin.end()
    this.proc?.kill()
    this.proc = null
  }
}
