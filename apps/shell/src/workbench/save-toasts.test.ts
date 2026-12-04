import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_SAVE_TOASTS, SAVE_TOAST_TIMEOUT_MS, SaveToastController } from './save-toasts'
import type { SaveEvent } from '../workspace/documents'

function started(path: string): SaveEvent {
  return { kind: 'started', path }
}

function succeeded(path: string): SaveEvent {
  return { kind: 'succeeded', path }
}

function failed(path: string): SaveEvent {
  return { kind: 'failed', path }
}

describe('save toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows progress immediately and keeps it visible while the save is pending', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))

    expect(controller.getSnapshot().toasts).toEqual([
      { id: 1, path: '/a.txt', state: 'saving', at: 1 },
    ])

    vi.advanceTimersByTime(30_000)
    expect(controller.getSnapshot().toasts).toHaveLength(1)
  })

  it('turns into a saved toast and dismisses after two seconds', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.apply(succeeded('/a.txt'))

    expect(controller.getSnapshot().toasts[0]).toMatchObject({ state: 'saved' })
    vi.advanceTimersByTime(SAVE_TOAST_TIMEOUT_MS - 1)
    expect(controller.getSnapshot().toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(controller.getSnapshot().toasts).toEqual([])
  })

  it('still confirms a save that completes immediately', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.apply(succeeded('/a.txt'))

    expect(controller.getSnapshot().toasts).toHaveLength(1)
    expect(controller.getSnapshot().toasts[0]?.state).toBe('saved')
  })

  it('suppresses the result when a pending toast is dismissed', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.dismiss('/a.txt')
    expect(controller.getSnapshot().toasts).toEqual([])

    controller.apply(succeeded('/a.txt'))
    expect(controller.getSnapshot().toasts).toEqual([])

    controller.apply(started('/a.txt'))
    expect(controller.getSnapshot().toasts[0]?.state).toBe('saving')
  })

  it('removes a dismissed saved toast without a result callback', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.apply(succeeded('/a.txt'))
    controller.dismiss('/a.txt')
    expect(controller.getSnapshot().toasts).toEqual([])
  })

  it('removes a failed save and ignores a result without an entry', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.apply(failed('/a.txt'))
    expect(controller.getSnapshot().toasts).toEqual([])

    controller.apply(succeeded('/missing.txt'))
    expect(controller.getSnapshot().toasts).toEqual([])
  })

  it('caps the stack, dropping settled toasts before pending ones', () => {
    const controller = new SaveToastController({ now: () => 1 })
    controller.apply(started('/a.txt'))
    controller.apply(started('/b.txt'))
    controller.apply(succeeded('/a.txt'))
    controller.apply(started('/c.txt'))
    expect(controller.getSnapshot().toasts.map((toast) => toast.path)).toEqual([
      '/a.txt',
      '/b.txt',
      '/c.txt',
    ])

    controller.apply(started('/d.txt'))
    expect(controller.getSnapshot().toasts.map((toast) => toast.path)).toEqual([
      '/b.txt',
      '/c.txt',
      '/d.txt',
    ])
    expect(controller.getSnapshot().toasts).toHaveLength(MAX_SAVE_TOASTS)
  })

  it('resets entries, suppression and timers', () => {
    const controller = new SaveToastController({ now: () => 1 })
    const listener = vi.fn()
    controller.subscribe(listener)
    controller.apply(started('/a.txt'))
    controller.apply(succeeded('/a.txt'))
    listener.mockClear()

    controller.reset()
    expect(controller.getSnapshot().toasts).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(SAVE_TOAST_TIMEOUT_MS)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
