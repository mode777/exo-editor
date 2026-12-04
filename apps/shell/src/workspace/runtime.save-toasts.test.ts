import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceRuntime } from './runtime'
import { MemoryWorkspaceProvider } from './providers/memory'
import { MemoryHandleStore } from './providers/folder/handle-store'
import type { FileStat, WorkspaceProvider } from './contract'

function memory(files: Record<string, string> = { '/a.txt': 'one' }): WorkspaceProvider {
  return new MemoryWorkspaceProvider({ now: () => 1, initialFiles: files })
}

function runtime(providers: WorkspaceProvider[]): WorkspaceRuntime {
  return new WorkspaceRuntime({
    providerFactory: () => {
      const next = providers.shift()
      if (!next) throw new Error('No provider queued')
      return next
    },
    supportsFolder: () => true,
    handleStore: new MemoryHandleStore(),
    eventTarget: new EventTarget(),
    now: () => 1,
  })
}

let active: WorkspaceRuntime | null = null

afterEach(async () => {
  await active?.dispose()
  active = null
  vi.useRealTimers()
})

describe('runtime save toasts', () => {
  it('shows progress and success for a document save', async () => {
    active = runtime([memory()])
    await active.openFolder()
    await active.documents.open('/a.txt')
    active.documents.updateText('/a.txt', 'edited')

    const saving = active.documents.save('/a.txt')
    expect(active.saveToasts.getSnapshot().toasts).toEqual([
      { id: 1, path: '/a.txt', state: 'saving', at: 1 },
    ])

    await expect(saving).resolves.toBe(true)
    expect(active.saveToasts.getSnapshot().toasts).toEqual([
      { id: 1, path: '/a.txt', state: 'saved', at: 1 },
    ])
  })

  it('clears a saved toast on a workspace switch', async () => {
    active = runtime([memory(), memory({ '/b.txt': 'two' })])
    await active.openFolder()
    await active.documents.open('/a.txt')
    active.documents.updateText('/a.txt', 'edited')
    await active.documents.save('/a.txt')
    expect(active.saveToasts.getSnapshot().toasts[0]?.state).toBe('saved')

    await active.openFolder()
    expect(active.saveToasts.getSnapshot().toasts).toEqual([])
  })

  it('clears save toasts on a workspace switch and ignores the late result', async () => {
    active = runtime([memory(), memory({ '/b.txt': 'two' })])
    await active.openFolder()
    await active.documents.open('/a.txt')
    active.documents.updateText('/a.txt', 'edited')

    const session = active.getSession()
    if (!session) throw new Error('No session')
    let resolveWrite: ((value: FileStat) => void) | undefined
    session.write = vi.fn(
      () =>
        new Promise<FileStat>((resolve) => {
          resolveWrite = resolve
        }),
    ) as typeof session.write

    const saving = active.documents.save('/a.txt')
    expect(active.saveToasts.getSnapshot().toasts).toHaveLength(1)

    await active.openFolder()
    expect(active.saveToasts.getSnapshot().toasts).toEqual([])

    resolveWrite?.({ path: '/a.txt', kind: 'file', size: 6, mtime: 1, version: 'v2' })
    await expect(saving).resolves.toBe(false)
    expect(active.saveToasts.getSnapshot().toasts).toEqual([])
  })
})
