import type { WorkspacePath } from '../workspace/contract'
import type { SaveEvent } from '../workspace/documents'

export const SAVE_TOAST_TIMEOUT_MS = 2_000
export const MAX_SAVE_TOASTS = 3

export type SaveToastState = 'saving' | 'saved'

export interface SaveToast {
  id: number
  path: WorkspacePath
  state: SaveToastState
  at: number
}

export interface SaveToastSnapshot {
  toasts: SaveToast[]
  revision: number
}

export interface SaveToastControllerOptions {
  now?: () => number
  setTimeout?: (handler: () => void, delay: number) => ReturnType<typeof setTimeout>
  clearTimeout?: (timer: ReturnType<typeof setTimeout>) => void
}

interface Entry {
  toast: SaveToast
  timer: ReturnType<typeof setTimeout> | null
}

const INITIAL_SNAPSHOT: SaveToastSnapshot = { toasts: [], revision: 0 }

/**
 * Workspace-scoped save feedback. The controller owns the text, timing and
 * suppression state; the toast component is presentation only.
 */
export class SaveToastController {
  private readonly now: () => number
  private readonly setTimeoutImpl: NonNullable<SaveToastControllerOptions['setTimeout']>
  private readonly clearTimeoutImpl: NonNullable<SaveToastControllerOptions['clearTimeout']>
  private readonly entries = new Map<WorkspacePath, Entry>()
  private readonly dismissed = new Set<WorkspacePath>()
  private readonly listeners = new Set<() => void>()
  private sequence = 0
  private snapshot: SaveToastSnapshot = INITIAL_SNAPSHOT

  constructor(options: SaveToastControllerOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.setTimeoutImpl =
      options.setTimeout ??
      ((handler, delay) => {
        return setTimeout(handler, delay)
      })
    this.clearTimeoutImpl =
      options.clearTimeout ??
      ((timer) => {
        clearTimeout(timer)
      })
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): SaveToastSnapshot => this.snapshot

  apply(event: SaveEvent): void {
    switch (event.kind) {
      case 'started':
        this.start(event.path)
        return
      case 'succeeded':
        this.succeed(event.path)
        return
      case 'failed':
      case 'cancelled':
        this.dismissed.delete(event.path)
        this.remove(event.path)
    }
  }

  dismiss(path: WorkspacePath): void {
    const entry = this.entries.get(path)
    if (!entry) return
    if (entry.toast.state === 'saving') this.dismissed.add(path)
    this.remove(path)
  }

  reset(): void {
    for (const entry of this.entries.values()) this.clearTimer(entry)
    this.entries.clear()
    this.dismissed.clear()
    this.publish()
  }

  private start(path: WorkspacePath): void {
    this.dismissed.delete(path)
    const existing = this.entries.get(path)
    if (existing) this.clearTimer(existing)
    const toast: SaveToast = {
      id: existing?.toast.id ?? ++this.sequence,
      path,
      state: 'saving',
      at: this.now(),
    }
    if (existing) {
      existing.toast = toast
      existing.timer = null
    } else {
      this.entries.set(path, { toast, timer: null })
    }
    this.prune()
    this.publish()
  }

  private succeed(path: WorkspacePath): void {
    if (this.dismissed.delete(path)) return
    const entry = this.entries.get(path)
    if (!entry) return
    entry.toast = { ...entry.toast, state: 'saved', at: this.now() }
    this.scheduleDismiss(path, entry)
    this.publish()
  }

  private scheduleDismiss(path: WorkspacePath, entry: Entry): void {
    this.clearTimer(entry)
    let timer: ReturnType<typeof setTimeout> | null = null
    timer = this.setTimeoutImpl(() => {
      const current = this.entries.get(path)
      if (!current || current.timer !== timer) return
      this.entries.delete(path)
      this.publish()
    }, SAVE_TOAST_TIMEOUT_MS)
    entry.timer = timer
  }

  private remove(path: WorkspacePath): void {
    const entry = this.entries.get(path)
    if (!entry) return
    this.clearTimer(entry)
    this.entries.delete(path)
    this.publish()
  }

  private clearTimer(entry: Entry): void {
    if (entry.timer === null) return
    this.clearTimeoutImpl(entry.timer)
    entry.timer = null
  }

  private prune(): void {
    while (this.entries.size > MAX_SAVE_TOASTS) {
      let settled: WorkspacePath | null = null
      for (const [path, entry] of this.entries) {
        if (entry.toast.state === 'saved') {
          settled = path
          break
        }
      }
      const path = settled ?? this.entries.keys().next().value ?? null
      if (path === null) return
      const entry = this.entries.get(path)
      if (entry) this.clearTimer(entry)
      this.entries.delete(path)
    }
  }

  private publish(): void {
    this.snapshot = {
      toasts: [...this.entries.values()].map((entry) => entry.toast),
      revision: this.snapshot.revision + 1,
    }
    for (const listener of [...this.listeners]) listener()
  }
}
