import {
  WorkspaceError,
  type FileStat,
  type WorkspaceChange,
  type WorkspacePath,
  type WorkspaceSession,
} from '../workspace/contract'
import { isReservedPath, normalizePath } from '../workspace/paths'

/** Per-file write cap for plugin general file operations. */
export const MAX_WORKSPACE_FILE_BYTES = 8 * 1024 * 1024
/** Live-byte budget per plugin identity and workspace generation. */
export const WORKSPACE_FILE_QUOTA_BYTES = 64 * 1024 * 1024

export interface WorkspaceFileTarget {
  identity: string
  pluginId: string
}

export interface WorkspaceFileWriteOptions {
  create?: boolean
  replace?: boolean
  expectedVersion?: string
}

export interface WorkspaceFileBrokerOptions {
  session: WorkspaceSession
  onChange?: (change: WorkspaceChange) => void
  maxFileBytes?: number
  quotaBytes?: number
}

interface Usage {
  tracked: Map<WorkspacePath, number>
  used: number
}

/**
 * One workspace generation's shared file-operation broker. It is deliberately
 * outside the per-frame session so two handler or view frames of the same
 * plugin share one quota and one mutation queue.
 */
export class WorkspaceFileBroker {
  private readonly session: WorkspaceSession
  private readonly onChange: ((change: WorkspaceChange) => void) | undefined
  private readonly maxFileBytes: number
  private readonly quotaBytes: number
  private readonly usages = new Map<string, Usage>()
  private readonly queues = new Map<string, Promise<unknown>>()
  private disposed = false

  constructor(options: WorkspaceFileBrokerOptions) {
    this.session = options.session
    this.onChange = options.onChange
    this.maxFileBytes = options.maxFileBytes ?? MAX_WORKSPACE_FILE_BYTES
    this.quotaBytes = options.quotaBytes ?? WORKSPACE_FILE_QUOTA_BYTES
  }

  async stat(target: WorkspaceFileTarget, path: WorkspacePath): Promise<FileStat> {
    this.assertAlive(path)
    const normalized = this.preparePath(path)
    return this.session.forPlugin(target.pluginId).stat(normalized)
  }

  async mkdir(
    target: WorkspaceFileTarget,
    path: WorkspacePath,
    options: { recursive?: boolean } = {},
  ): Promise<FileStat> {
    this.assertAlive(path)
    const normalized = this.preparePath(path)
    return this.enqueue(target.identity, async () => {
      this.assertAlive(normalized)
      const facade = this.session.forPlugin(target.pluginId)
      await facade.mkdir(normalized, {
        recursive: options.recursive ?? false,
      })
      const stat = await facade.stat(normalized)
      this.emit({ kind: 'created', path: normalized, stat })
      return stat
    })
  }

  async writeFile(
    target: WorkspaceFileTarget,
    path: WorkspacePath,
    data: Uint8Array,
    options: WorkspaceFileWriteOptions = {},
  ): Promise<FileStat> {
    this.assertAlive(path)
    const normalized = this.preparePath(path)
    const create = options.create ?? true
    const replace = options.replace ?? true
    if (!create && !replace) {
      throw new WorkspaceError('unsupported', 'A write must create or replace the target.', {
        path: normalized,
      })
    }
    const limit = Math.min(
      this.maxFileBytes,
      this.session.capabilities().maxFileSize ?? this.maxFileBytes,
    )
    if (data.byteLength > limit) {
      throw new WorkspaceError(
        'too-large',
        `Workspace files are limited to ${limit} bytes; this write is ${data.byteLength} bytes.`,
        { path: normalized },
      )
    }

    return this.enqueue(target.identity, async () => {
      this.assertAlive(normalized)
      const facade = this.session.forPlugin(target.pluginId)
      const usage = this.usage(target.identity)
      const before = await this.tryStat(facade, normalized)
      if (options.expectedVersion !== undefined && !before) {
        throw new WorkspaceError('not-found', 'The file does not exist.', { path: normalized })
      }
      const previousTracked = usage.tracked.get(normalized) ?? 0
      const reserved = Math.max(0, data.byteLength - previousTracked)
      if (usage.used + reserved > this.quotaBytes) {
        throw new WorkspaceError(
          'quota-exceeded',
          'The plugin workspace write budget is exhausted.',
          { path: normalized },
        )
      }
      usage.used += reserved
      try {
        const stat = await facade.write(normalized, data, {
          create,
          createOnly: create && !replace,
          ...(options.expectedVersion === undefined ? {} : { ifVersion: options.expectedVersion }),
        })
        usage.used += data.byteLength - previousTracked - reserved
        if (usage.used < 0) usage.used = 0
        usage.tracked.set(normalized, data.byteLength)
        this.emit({
          kind: before ? 'changed' : 'created',
          path: normalized,
          stat,
        })
        return stat
      } catch (error) {
        usage.used -= reserved
        if (usage.used < 0) usage.used = 0
        throw error
      }
    })
  }

  async deleteFile(target: WorkspaceFileTarget, path: WorkspacePath): Promise<void> {
    this.assertAlive(path)
    const normalized = this.preparePath(path)
    return this.enqueue(target.identity, async () => {
      this.assertAlive(normalized)
      if (normalized === '/') {
        throw new WorkspaceError('permission-denied', 'The workspace root cannot be removed.', {
          path: normalized,
        })
      }
      const facade = this.session.forPlugin(target.pluginId)
      const stat = await facade.stat(normalized)
      if (stat.kind !== 'file') {
        throw new WorkspaceError('not-a-file', 'The path is a directory.', { path: normalized })
      }
      await facade.remove(normalized, { recursive: false })
      this.release(target.identity, normalized)
      this.emit({ kind: 'deleted', path: normalized })
    })
  }

  async deleteDirectory(target: WorkspaceFileTarget, path: WorkspacePath): Promise<void> {
    this.assertAlive(path)
    const normalized = this.preparePath(path)
    return this.enqueue(target.identity, async () => {
      this.assertAlive(normalized)
      if (normalized === '/') {
        throw new WorkspaceError('permission-denied', 'The workspace root cannot be removed.', {
          path: normalized,
        })
      }
      const facade = this.session.forPlugin(target.pluginId)
      const stat = await facade.stat(normalized)
      if (stat.kind !== 'directory') {
        throw new WorkspaceError('not-a-directory', 'The path is a file.', { path: normalized })
      }
      const children = await this.session.list(normalized, { depth: 'one' })
      if (children.length > 0) {
        throw new WorkspaceError('not-empty', 'The directory is not empty.', { path: normalized })
      }
      await facade.remove(normalized, { recursive: false })
      this.emit({ kind: 'deleted', path: normalized })
    })
  }

  /** Workspace teardown: drop quotas and queued callbacks for this generation. */
  dispose(): void {
    this.disposed = true
    this.usages.clear()
    this.queues.clear()
  }

  private preparePath(path: WorkspacePath): WorkspacePath {
    const normalized = normalizePath(path)
    if (isReservedPath(normalized, this.session.capabilities().caseSensitive)) {
      throw new WorkspaceError('permission-denied', 'The path is reserved for the shell.', {
        path: normalized,
      })
    }
    return normalized
  }

  private usage(identity: string): Usage {
    const existing = this.usages.get(identity)
    if (existing) return existing
    const usage: Usage = { tracked: new Map(), used: 0 }
    this.usages.set(identity, usage)
    return usage
  }

  private release(identity: string, path: WorkspacePath): void {
    const usage = this.usages.get(identity)
    if (!usage) return
    const tracked = usage.tracked.get(path)
    if (tracked === undefined) return
    usage.tracked.delete(path)
    usage.used = Math.max(0, usage.used - tracked)
  }

  private async tryStat(
    facade: ReturnType<WorkspaceSession['forPlugin']>,
    path: WorkspacePath,
  ): Promise<FileStat | null> {
    try {
      return await facade.stat(path)
    } catch (error) {
      if (error instanceof WorkspaceError && error.code === 'not-found') return null
      throw error
    }
  }

  private enqueue<T>(identity: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(identity) ?? Promise.resolve()
    const next = previous.then(task, task)
    this.queues.set(
      identity,
      next.then(
        () => undefined,
        () => undefined,
      ),
    )
    return next
  }

  private emit(change: WorkspaceChange): void {
    if (this.disposed) return
    try {
      this.onChange?.(change)
    } catch {
      // A change listener must not break the operation that produced it.
    }
  }

  private assertAlive(path?: WorkspacePath): void {
    if (this.disposed) {
      throw new WorkspaceError('aborted', 'The workspace operation was cancelled.', { path })
    }
  }
}
