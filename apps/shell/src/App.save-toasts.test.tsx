import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { WorkspaceRuntime } from './workspace/runtime'
import { MemoryWorkspaceProvider } from './workspace/providers/memory'
import { MemoryHandleStore } from './workspace/providers/folder/handle-store'
import { configurePresetStore, clearWorkspaceTabs } from './workbench/tabs'

let active: {
  provider: MemoryWorkspaceProvider
  runtime: WorkspaceRuntime
  container: HTMLDivElement
  root: Root
} | null = null

async function mountWorkspace(files: Record<string, string>) {
  const provider = new MemoryWorkspaceProvider({ now: () => 1, initialFiles: files })
  const runtime = new WorkspaceRuntime({
    providerFactory: () => provider,
    supportsFolder: () => true,
    handleStore: new MemoryHandleStore(),
    eventTarget: new EventTarget(),
    now: () => 1,
  })
  await runtime.start()
  await runtime.openFolder()

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => root.render(<App runtime={runtime} />))
  active = { provider, runtime, container, root }
  return active
}

async function openFile(container: HTMLElement, name: string) {
  const row = await vi.waitFor(() => {
    const found =
      Array.from(container.querySelectorAll<HTMLElement>('.exo-tree-row')).find((element) =>
        element.textContent?.includes(name),
      ) ?? null
    expect(found).not.toBeNull()
    return found as HTMLElement
  })
  row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  await vi.waitFor(() => expect(container.querySelector('textarea')).not.toBeNull())
  return container.querySelector('textarea') as HTMLTextAreaElement
}

function setNativeValue(element: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  setter?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  localStorage.clear()
  configurePresetStore()
  clearWorkspaceTabs()
})

afterEach(async () => {
  vi.useRealTimers()
  if (active) {
    const { runtime, root, container } = active
    await act(async () => root.unmount())
    container.remove()
    await runtime.dispose()
    active = null
  }
  document.body.innerHTML = ''
})

describe('save toast integration', () => {
  it('shows saving while a write is pending and saved when it resolves', async () => {
    const { runtime, container } = await mountWorkspace({ '/a.txt': 'one' })
    const textarea = await openFile(container, 'a.txt')
    await act(async () => setNativeValue(textarea, 'edited'))

    const session = runtime.getSession()
    if (!session) throw new Error('No session')
    const originalWrite = session.write.bind(session)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(session, 'write').mockImplementation(async (...args) => {
      await gate
      return originalWrite(...args)
    })

    vi.useFakeTimers()
    let saving: Promise<boolean> | undefined
    await act(async () => {
      saving = runtime.saveActiveDocument()
    })
    expect(container.textContent).toContain('Saving /a.txt')
    expect(container.textContent).not.toContain('Saved /a.txt')

    await act(async () => {
      release()
      await saving
    })
    expect(container.textContent).toContain('Saved /a.txt')

    await act(async () => {
      vi.advanceTimersByTime(2_000)
    })
    expect(container.textContent).not.toContain('Saved /a.txt')
  })

  it('leaves a failed save in the document instead of a toast', async () => {
    const { provider, runtime, container } = await mountWorkspace({ '/a.txt': 'one' })
    const textarea = await openFile(container, 'a.txt')
    await act(async () => setNativeValue(textarea, 'edited'))
    provider.seed('/a.txt', 'outside')

    await act(async () => {
      await runtime.saveActiveDocument()
    })

    expect(container.textContent).not.toContain('Saving /a.txt')
    expect(container.textContent).not.toContain('Saved /a.txt')
    expect(container.textContent).toContain('This file changed on disk')
    expect(container.textContent).toContain('Saving will conflict with the newer content')
  })
})
