import { describe, expect, it } from 'vitest'
import { MemoryWorkspaceProvider } from '../workspace/providers/memory'
import { Session } from '../workspace/session'
import type { WorkspaceChange } from '../workspace/contract'
import { WorkspaceFileBroker } from './workspace-files'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function makeBroker(options: { maxFileBytes?: number; quotaBytes?: number } = {}) {
  const provider = new MemoryWorkspaceProvider({
    now: () => 1000,
    initialFiles: {
      '/existing.txt': 'old',
    },
  })
  const handle = await provider.open()
  const session = new Session(handle)
  const changes: WorkspaceChange[] = []
  const broker = new WorkspaceFileBroker({
    session,
    onChange: (change) => changes.push(change),
    ...options,
  })
  return { provider, session, broker, changes }
}

const target = { identity: 'https://plugins.example.com::com.example', pluginId: 'com.example' }

describe('workspace file broker', () => {
  it('creates a missing file with parents and replaces it by default', async () => {
    const { broker, changes, session } = await makeBroker()

    const created = await broker.writeFile(target, '/cache/index.json', encoder.encode('one'))
    expect(created).toMatchObject({ path: '/cache/index.json', kind: 'file' })
    expect(decoder.decode(await session.read('/cache/index.json'))).toBe('one')
    expect(changes.map((change) => change.kind)).toEqual(['created'])

    const replaced = await broker.writeFile(target, '/cache/index.json', encoder.encode('two'))
    expect(replaced.version).not.toBe(created.version)
    expect(decoder.decode(await session.read('/cache/index.json'))).toBe('two')
    expect(changes.map((change) => change.kind)).toEqual(['created', 'changed'])
  })

  it('honours create-only and replace-only modes', async () => {
    const { broker, session } = await makeBroker()

    await expect(
      broker.writeFile(target, '/existing.txt', encoder.encode('nope'), {
        create: true,
        replace: false,
      }),
    ).rejects.toMatchObject({ code: 'already-exists' })
    expect(decoder.decode(await session.read('/existing.txt'))).toBe('old')

    await expect(
      broker.writeFile(target, '/missing.txt', encoder.encode('nope'), {
        create: false,
        replace: true,
      }),
    ).rejects.toMatchObject({ code: 'not-found' })

    await broker.writeFile(target, '/new.txt', encoder.encode('new'), {
      create: true,
      replace: false,
    })
    expect(decoder.decode(await session.read('/new.txt'))).toBe('new')
  })

  it('detects version conflicts and never applies a stale write', async () => {
    const { broker, session } = await makeBroker()
    const loaded = await broker.stat(target, '/existing.txt')

    await broker.writeFile(target, '/existing.txt', encoder.encode('newer'))
    await expect(
      broker.writeFile(target, '/existing.txt', encoder.encode('stale'), {
        expectedVersion: loaded.version,
      }),
    ).rejects.toMatchObject({ code: 'conflict' })
    expect(decoder.decode(await session.read('/existing.txt'))).toBe('newer')

    await expect(
      broker.writeFile(target, '/missing.txt', encoder.encode('x'), {
        expectedVersion: 'm1',
      }),
    ).rejects.toMatchObject({ code: 'not-found' })
    await expect(broker.stat(target, '/missing.txt')).rejects.toMatchObject({
      code: 'not-found',
    })
  })

  it('serializes same-version writes so only one commits', async () => {
    const { broker, session } = await makeBroker()
    const loaded = await broker.stat(target, '/existing.txt')

    const results = await Promise.allSettled([
      broker.writeFile(target, '/existing.txt', encoder.encode('first'), {
        expectedVersion: loaded.version,
      }),
      broker.writeFile(target, '/existing.txt', encoder.encode('second'), {
        expectedVersion: loaded.version,
      }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const rejected = results.find((result) => result.status === 'rejected')
    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toMatchObject({ code: 'conflict' })
    }
    const content = decoder.decode(await session.read('/existing.txt'))
    expect(['first', 'second']).toContain(content)
  })

  it('creates directories recursively and deletes only empty directories', async () => {
    const { broker, changes, session } = await makeBroker()

    const created = await broker.mkdir(target, '/cache/generators/v1', { recursive: true })
    expect(created.kind).toBe('directory')
    expect((await session.stat('/cache/generators/v1')).kind).toBe('directory')

    await broker.writeFile(target, '/cache/generators/v1/a.json', encoder.encode('a'))
    await expect(broker.deleteDirectory(target, '/cache/generators')).rejects.toMatchObject({
      code: 'not-empty',
    })

    await broker.deleteFile(target, '/cache/generators/v1/a.json')
    await broker.deleteDirectory(target, '/cache/generators/v1')
    await expect(session.stat('/cache/generators/v1')).rejects.toMatchObject({
      code: 'not-found',
    })
    expect(changes.map((change) => change.kind)).toEqual([
      'created',
      'created',
      'deleted',
      'deleted',
    ])
  })

  it('rejects the wrong deletion kind and the workspace root', async () => {
    const { broker } = await makeBroker()

    await expect(broker.deleteFile(target, '/')).rejects.toMatchObject({
      code: 'permission-denied',
    })
    await expect(broker.deleteDirectory(target, '/existing.txt')).rejects.toMatchObject({
      code: 'not-a-directory',
    })
    await expect(broker.deleteDirectory(target, '/')).rejects.toMatchObject({
      code: 'permission-denied',
    })
  })

  it('enforces per-file and quota limits and releases failed reservations', async () => {
    const { broker, session } = await makeBroker({ maxFileBytes: 8, quotaBytes: 10 })

    await expect(
      broker.writeFile(target, '/big.txt', encoder.encode('123456789')),
    ).rejects.toMatchObject({ code: 'too-large' })
    await expect(session.stat('/big.txt')).rejects.toMatchObject({ code: 'not-found' })

    await broker.writeFile(target, '/a.txt', encoder.encode('123456'))
    await expect(broker.writeFile(target, '/b.txt', encoder.encode('12345'))).rejects.toMatchObject(
      { code: 'quota-exceeded' },
    )

    // A failed conflict must not consume the reservation.
    const loaded = await broker.stat(target, '/a.txt')
    await broker.writeFile(target, '/a.txt', encoder.encode('654321'))
    await expect(
      broker.writeFile(target, '/a.txt', encoder.encode('12345'), {
        expectedVersion: loaded.version,
      }),
    ).rejects.toMatchObject({ code: 'conflict' })
    await broker.writeFile(target, '/b.txt', encoder.encode('1234'))

    await broker.deleteFile(target, '/a.txt')
    const remaining = await broker.stat(target, '/b.txt')
    expect(remaining.kind).toBe('file')
  })

  it('counts a replacement by its delta and releases deleted bytes', async () => {
    const { broker } = await makeBroker({ quotaBytes: 10 })
    await broker.writeFile(target, '/a.txt', encoder.encode('123456'))
    await broker.writeFile(target, '/a.txt', encoder.encode('12345678'))
    await broker.writeFile(target, '/b.txt', encoder.encode('12'))
    await expect(broker.writeFile(target, '/c.txt', encoder.encode('1'))).rejects.toMatchObject({
      code: 'quota-exceeded',
    })

    await broker.deleteFile(target, '/a.txt')
    await broker.writeFile(target, '/c.txt', encoder.encode('1'))
    expect((await broker.stat(target, '/c.txt')).kind).toBe('file')
  })

  it('drops queued work and resets quota state on dispose', async () => {
    const { broker, changes } = await makeBroker({ quotaBytes: 4 })
    await broker.writeFile(target, '/a.txt', encoder.encode('1234'))
    await expect(broker.writeFile(target, '/b.txt', encoder.encode('1'))).rejects.toMatchObject({
      code: 'quota-exceeded',
    })

    broker.dispose()
    await expect(broker.writeFile(target, '/b.txt', encoder.encode('1'))).rejects.toMatchObject({
      code: 'aborted',
    })
    expect(changes).toHaveLength(1)

    const fresh = await makeBroker({ quotaBytes: 4 })
    await fresh.broker.writeFile(target, '/a.txt', encoder.encode('1234'))
    expect(fresh.changes).toHaveLength(1)
  })

  it('denies reserved paths and stat returns minimal metadata', async () => {
    const { broker } = await makeBroker()
    await expect(broker.writeFile(target, '/exo.json', encoder.encode('x'))).rejects.toMatchObject({
      code: 'permission-denied',
    })
    await expect(broker.mkdir(target, '/.exo/cache')).rejects.toMatchObject({
      code: 'permission-denied',
    })

    const stat = await broker.stat(target, '/existing.txt')
    expect(Object.keys(stat).sort()).toEqual(['kind', 'mtime', 'path', 'size', 'version'])
    expect(stat).toMatchObject({ path: '/existing.txt', kind: 'file', size: 3 })
  })
})
