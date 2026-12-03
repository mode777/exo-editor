/* Shared Exo handler fixture. No build step and no dependencies. */
;(function () {
  const params = new URLSearchParams(location.hash.slice(1))
  const host = params.get('exo-host')
  const sessionId = params.get('exo-session')
  const mode = params.get('exo-mode')
  const fixtureMode = window.EXO_FIXTURE_MODE || 'default'
  const observation = document.getElementById('observation')

  const state = {
    fixtureMode,
    mode,
    origin: location.origin,
    phase: 'starting',
    file: null,
    init: null,
    settings: {},
    subscriptions: [],
    events: [],
    reads: [],
    picks: [],
    pickReads: [],
    pendingPickRead: null,
    lists: [],
    listReads: [],
    pendingListRead: null,
    listStarted: false,
    files: { actions: [], running: false, started: false },
    fileOperations: 0,
    local: { subscription: null, published: [], events: [] },
    instanceId: null,
    activeEditor: null,
    history: [],
    panelEdits: [],
    historySaved: '',
    historyUndo: [],
    historyRedo: [],
    historyActions: [],
    historyInitialized: false,
    pendingSaveBuffer: null,
    dirty: false,
    disposed: 'pending',
    external: null,
    saveCount: 0,
    saveResult: null,
    commands: [],
    errors: [],
  }

  const filePending = new Map()

  function render() {
    state.origin = location.origin
    observation.textContent = JSON.stringify(state)
    document.title = `Exo fixture ${fixtureMode} ${state.phase} events:${state.events.length} picks:${state.picks.length} lists:${state.lists.length} files:${state.files.actions.length} local:${state.local.events.length} history:${state.historyActions.length}`
  }

  function post(type, payload, replyTo, id) {
    const message = { exo: 1, type }
    if (id) message.id = id
    if (replyTo) message.replyTo = replyTo
    if (payload !== undefined) message.payload = payload
    parent.postMessage(message, host)
  }

  function requestFile(requestId) {
    post('plugin/request-file', { path: state.file.path, encoding: 'utf8' }, undefined, requestId)
  }

  function pickFiles() {
    if (fixtureMode !== 'picker') return
    post('plugin/request-files', { multiple: false }, undefined, `pick-${state.picks.length + 1}`)
  }

  const listProbes = [
    { id: 'list-root', path: '/' },
    { id: 'list-dir', path: '.' },
    { id: 'list-big', path: '/listing/big' },
    { id: 'list-file', path: null },
    { id: 'list-missing', path: '/missing-listing-dir' },
    { id: 'list-reserved', path: '/exo.json' },
  ]
  let listProbeIndex = 0

  function requestList(requestId, path, cursor) {
    post(
      'plugin/request-list',
      cursor === undefined ? { path } : { path, cursor },
      undefined,
      requestId,
    )
  }

  function startListing() {
    if (fixtureMode !== 'list' || state.listStarted) return
    state.listStarted = true
    nextListProbe()
  }

  function nextListProbe() {
    if (listProbeIndex >= listProbes.length) return
    const probe = listProbes[listProbeIndex]
    listProbeIndex += 1
    requestList(probe.id, probe.path === null ? state.file.path : probe.path)
  }

  function isListProbe(replyTo) {
    return (
      replyTo === 'list-root-2' ||
      replyTo === 'list-big-2' ||
      listProbes.some((probe) => probe.id === replyTo)
    )
  }

  function fileRequest(type, payload) {
    state.fileOperations += 1
    const id = `files-${state.fileOperations}`
    return new Promise((resolve, reject) => {
      filePending.set(id, { resolve, reject })
      post(type, payload, undefined, id)
    })
  }

  async function recordFileAction(name, action) {
    try {
      const value = await action()
      state.files.actions.push({ name, ok: true, value })
      render()
      return value
    } catch (error) {
      state.files.actions.push({
        name,
        ok: false,
        code: error && error.code ? error.code : String(error),
      })
      render()
      return undefined
    }
  }

  async function runFileChecks() {
    if (fixtureMode !== 'files' || state.files.running) return
    state.files.running = true
    state.files.started = true
    const base = '/fixture-files'
    const data = `${base}/data.txt`

    await recordFileAction('mkdir', () =>
      fileRequest('plugin/mkdir', { path: base, recursive: true }),
    )
    await recordFileAction('mkdir-recursive', () =>
      fileRequest('plugin/mkdir', { path: `${base}/nested/deep`, recursive: true }),
    )
    const created = await recordFileAction('create', () =>
      fileRequest('plugin/write-file', {
        path: data,
        text: 'v1',
        create: true,
        replace: false,
      }),
    )
    await recordFileAction('replace', () =>
      fileRequest('plugin/write-file', {
        path: data,
        text: 'v2',
        expectedVersion: created && created.version,
      }),
    )
    await recordFileAction('create-only-collision', () =>
      fileRequest('plugin/write-file', {
        path: data,
        text: 'nope',
        create: true,
        replace: false,
      }),
    )
    await recordFileAction('conflict', () =>
      fileRequest('plugin/write-file', {
        path: data,
        text: 'stale',
        expectedVersion: created && created.version,
      }),
    )
    await recordFileAction('stat-file', () => fileRequest('plugin/stat', { path: data }))
    await recordFileAction('exists-true', () => fileRequest('plugin/stat', { path: data }))
    await recordFileAction('exists-false', () =>
      fileRequest('plugin/stat', { path: `${base}/missing` }),
    )
    await recordFileAction('write-child', () =>
      fileRequest('plugin/write-file', {
        path: `${base}/nested/deep/child.txt`,
        text: 'child',
      }),
    )
    await recordFileAction('delete-non-empty', () =>
      fileRequest('plugin/delete-directory', { path: `${base}/nested` }),
    )
    await recordFileAction('delete-file', () =>
      fileRequest('plugin/delete-file', { path: `${base}/nested/deep/child.txt` }),
    )
    await recordFileAction('delete-empty-deep', () =>
      fileRequest('plugin/delete-directory', { path: `${base}/nested/deep` }),
    )
    await recordFileAction('delete-empty-nested', () =>
      fileRequest('plugin/delete-directory', { path: `${base}/nested` }),
    )
    await recordFileAction('delete-data', () => fileRequest('plugin/delete-file', { path: data }))
    await recordFileAction('delete-base', () =>
      fileRequest('plugin/delete-directory', { path: base }),
    )
    state.files.running = false
    render()
  }

  async function runConcurrentFileChecks() {
    if (fixtureMode !== 'files' || state.files.running) return
    state.files.running = true
    await new Promise((resolve) => setTimeout(resolve, 1100))
    const base = '/fixture-files'
    const data = `${base}/concurrent.txt`
    await recordFileAction('concurrent-mkdir', () =>
      fileRequest('plugin/mkdir', { path: base, recursive: true }),
    )
    const created = await recordFileAction('concurrent-create', () =>
      fileRequest('plugin/write-file', { path: data, text: 'start' }),
    )
    const results = await Promise.allSettled([
      fileRequest('plugin/write-file', {
        path: data,
        text: 'first',
        expectedVersion: created && created.version,
      }),
      fileRequest('plugin/write-file', {
        path: data,
        text: 'second',
        expectedVersion: created && created.version,
      }),
    ])
    state.files.actions.push({
      name: 'concurrent-results',
      ok: results.filter((result) => result.status === 'fulfilled').length === 1,
      value: results.map((result) =>
        result.status === 'fulfilled'
          ? { ok: true, version: result.value && result.value.version }
          : { ok: false, code: result.reason && result.reason.code },
      ),
    })
    render()
    await recordFileAction('concurrent-delete', () =>
      fileRequest('plugin/delete-file', { path: data }),
    )
    await recordFileAction('concurrent-delete-base', () =>
      fileRequest('plugin/delete-directory', { path: base }),
    )
    state.files.running = false
    render()
  }

  async function runQuotaFileChecks() {
    if (fixtureMode !== 'files' || state.files.running) return
    state.files.running = true
    await new Promise((resolve) => setTimeout(resolve, 1100))
    const base = '/fixture-files-quota'
    await recordFileAction('quota-mkdir', () =>
      fileRequest('plugin/mkdir', { path: base, recursive: true }),
    )
    const written = []
    for (let index = 0; index < 9; index += 1) {
      await recordFileAction(`quota-write-${index + 1}`, () =>
        fileRequest('plugin/write-file', {
          path: `${base}/${index + 1}.bin`,
          bytes: new ArrayBuffer(8 * 1024 * 1024),
        }),
      )
      const result = state.files.actions.at(-1)
      if (result && result.ok) written.push(index + 1)
      if (result && result.code === 'quota-exceeded') break
    }
    for (const index of written) {
      await recordFileAction(`quota-delete-${index}`, () =>
        fileRequest('plugin/delete-file', { path: `${base}/${index}.bin` }),
      )
    }
    await recordFileAction('quota-delete-base', () =>
      fileRequest('plugin/delete-directory', { path: base }),
    )
    state.files.running = false
    render()
  }

  function onFileOperationResult(type, replyTo, payload) {
    const pending = filePending.get(replyTo)
    if (!pending) return false
    filePending.delete(replyTo)
    pending.resolve(payload)
    return true
  }

  function onFileOperationError(replyTo, payload) {
    const pending = filePending.get(replyTo)
    if (!pending) return false
    filePending.delete(replyTo)
    const error = new Error(payload && payload.code ? payload.code : 'internal')
    error.code = payload && payload.code ? payload.code : 'internal'
    pending.reject(error)
    return true
  }

  function onListResult(replyTo, payload) {
    const entries = Array.isArray(payload.entries) ? payload.entries : []
    state.lists.push({
      id: replyTo,
      count: entries.length,
      first: entries[0] || null,
      entries: entries
        .slice(0, 5)
        .map((entry) =>
          entry.kind === 'file' ? `${entry.path} (file ${entry.size})` : `${entry.path} (dir)`,
        ),
      nextCursor: payload.nextCursor || null,
      reserved: entries.filter(
        (entry) =>
          entry.path === '/exo.json' ||
          entry.path === '/.exo' ||
          String(entry.path).startsWith('/.exo/'),
      ).length,
    })
    render()

    if (replyTo === 'list-root') {
      const file = entries.find(
        (entry) => entry.kind === 'file' && entry.path !== (state.file && state.file.path),
      )
      if (file) {
        state.pendingListRead = file.path
        post('plugin/request-file', { path: file.path, encoding: 'utf8' }, undefined, 'list-read')
      }
      if (payload.nextCursor) {
        requestList('list-root-2', '/', payload.nextCursor)
        return
      }
    }
    if (replyTo === 'list-big' && payload.nextCursor) {
      requestList('list-big-2', '/listing/big', payload.nextCursor)
      return
    }
    if (isListProbe(replyTo)) nextListProbe()
  }

  function onFileSelected(payload) {
    const paths = payload && Array.isArray(payload.paths) ? payload.paths : []
    state.picks.push({ paths })
    render()
    if (paths.length > 0) {
      state.pendingPickRead = paths[0]
      post(
        'plugin/request-file',
        { path: paths[0], encoding: 'utf8' },
        undefined,
        `pick-read-${state.picks.length}`,
      )
    }
  }

  function onInit(payload) {
    console.log('EXO_EDITOR init', payload && payload.file && payload.file.path)
    if (state.phase !== 'starting') return
    state.phase = 'active'
    state.file = payload.file
    state.permissions = payload.permissions
    state.capabilities = payload.capabilities
    state.limits = payload.limits
    state.settings = payload.settings || {}
    state.init = {
      theme: payload.theme,
      workspace: payload.workspace,
      permissions: payload.permissions,
      settings: payload.settings,
    }
    state.instanceId =
      payload.editor && payload.editor.instanceId ? payload.editor.instanceId : null
    if (fixtureMode === 'bound' && state.instanceId) {
      // A handler is mounted for the active tab; seed the local view of the
      // active editor so the fixture can gate before the first event arrives.
      state.activeEditor = {
        pluginId: payload.plugin && payload.plugin.id,
        path: payload.file && payload.file.path,
        instanceId: state.instanceId,
      }
    }
    if (fixtureMode === 'events') subscribeAll()
    if (fixtureMode === 'local-events') subscribeLocal()
    if (fixtureMode === 'bound') {
      subscribeLocal()
      post('plugin/subscribe', { topic: 'editor/active' }, undefined, 'sub-active-editor')
    }
    if (fixtureMode === 'list') setTimeout(startListing, 300)
    render()
    // Delay the first read so a verifier can observe init without content.
    setTimeout(() => requestFile('read-1'), 500)
  }

  function subscribeAll() {
    for (const topic of [
      'theme/changed',
      'workspace/file-changed',
      'workspace/closed',
      'config/changed',
    ]) {
      post('plugin/subscribe', { topic }, undefined, `sub-${topic}`)
    }
  }

  function subscribeLocal() {
    post('plugin/subscribe', { topic: 'local/fixture' }, undefined, 'sub-local')
  }

  function publishBound(payload) {
    post('plugin/publish', { topic: 'local/fixture', payload }, undefined, `bound-${Date.now()}`)
  }

  function publishLocal() {
    const n = state.local.published.length + 1
    post(
      'plugin/publish',
      {
        topic: 'local/fixture',
        payload: { path: state.file && state.file.path, n },
      },
      undefined,
      `pub-${n}`,
    )
  }

  function onSubscribed(payload) {
    state.subscriptions.push(payload)
    if (payload && payload.topic === 'local/fixture') state.local.subscription = payload
    console.log('EXO_EDITOR subscribed', payload && payload.topic, payload && payload.seq)
    render()
  }

  function onPublished(payload) {
    state.local.published.push({
      topic: payload && payload.topic,
      seq: payload && payload.seq,
    })
    console.log('EXO_EDITOR published', payload && payload.topic, payload && payload.seq)
    render()
  }

  function onEvent(payload) {
    state.events.push(payload)
    if (payload && payload.topic === 'editor/active') {
      state.activeEditor = payload.payload.active
        ? {
            pluginId: payload.payload.pluginId,
            path: payload.payload.path,
            instanceId: payload.payload.instanceId,
          }
        : null
    }
    if (
      fixtureMode === 'bound' &&
      payload &&
      payload.topic === 'local/fixture' &&
      payload.payload &&
      payload.payload.target === state.instanceId
    ) {
      const message = payload.payload
      if (message.kind === 'snapshot') {
        publishBound({
          kind: 'snapshot',
          instanceId: state.instanceId,
          text: state.buffer || '',
        })
      } else if (message.kind === 'edit') {
        state.history.push(state.buffer || '')
        state.buffer = `${state.buffer || ''}${message.text || ''}`
        state.panelEdits.push({ kind: 'edit', text: message.text || '' })
        markDirty()
        publishBound({ kind: 'applied', instanceId: state.instanceId, text: state.buffer })
      } else if (message.kind === 'undo') {
        if (state.history.length > 0) {
          state.buffer = state.history.pop()
          state.panelEdits.push({ kind: 'undo' })
          markDirty()
          publishBound({ kind: 'applied', instanceId: state.instanceId, text: state.buffer })
        }
      }
    }
    if (payload && typeof payload.topic === 'string' && payload.topic.startsWith('local/')) {
      state.local.events.push(payload)
    }
    if (
      payload &&
      payload.topic === 'config/changed' &&
      payload.payload &&
      payload.payload.values
    ) {
      state.settings = payload.payload.values
    }
    console.log('EXO_EDITOR event', payload && payload.topic, payload && payload.seq)
    render()
  }

  function onContent(payload) {
    console.log(
      'EXO_EDITOR content',
      payload && payload.path,
      typeof payload.text === 'string' ? payload.text.length : 'binary',
    )
    state.reads.push({
      path: payload.path,
      version: payload.version,
      length: typeof payload.text === 'string' ? payload.text.length : -1,
    })
    if (fixtureMode === 'picker' && state.pendingPickRead === payload.path) {
      state.pickReads.push({
        path: payload.path,
        version: payload.version,
        length: typeof payload.text === 'string' ? payload.text.length : -1,
      })
      state.pendingPickRead = null
      if (typeof payload.text === 'string') {
        state.buffer = `${state.buffer || ''}\n[fixture picked ${payload.path}]`
      }
      markDirty()
      return
    }
    if (fixtureMode === 'list' && state.pendingListRead === payload.path) {
      state.listReads.push({
        path: payload.path,
        version: payload.version,
        length: typeof payload.text === 'string' ? payload.text.length : -1,
      })
      state.pendingListRead = null
      render()
      return
    }
    if (fixtureMode === 'history' && typeof payload.text === 'string') {
      if (state.historyInitialized) return
      state.historyInitialized = true
      state.historySaved = payload.text
      state.buffer = `${payload.text}\n[fixture history edit]`
      state.historyUndo.push(payload.text)
      state.historyActions.push({ action: 'edit', buffer: state.buffer })
      setDirty(true)
      return
    }
    if (typeof payload.text === 'string' && !state.dirty) {
      state.buffer = payload.text
    }
    render()
    if (fixtureMode === 'files') {
      // Stay clean on open so file operations cannot be confused with a save.
      return
    }
    if (fixtureMode === 'local-events') {
      // Stay clean on open so the local-event check does not prompt a save.
      return
    }
    if (fixtureMode === 'bound') {
      // The bound editor stays clean on open and becomes dirty only after a
      // panel edit or undo.
      return
    }
    if (fixtureMode === 'repeat' && state.reads.length === 1) {
      requestFile('read-2')
      return
    }
    if (fixtureMode === 'events') {
      // The events fixture stays clean on open and only simulates a local edit
      // after an external change, so save and return-to-clean are observable.
      if (state.external) markDirty()
      return
    }
    if (state.dirty) return
    markDirty()
  }

  function markDirty() {
    setDirty(true)
  }

  function setDirty(value) {
    if (state.dirty === value) return
    state.dirty = value
    render()
    console.log('EXO_EDITOR dirty', value)
    post('plugin/dirty', { dirty: value })
  }

  function onHistory(action) {
    if (fixtureMode !== 'history') return
    const from = action === 'undo' ? state.historyUndo : state.historyRedo
    const to = action === 'undo' ? state.historyRedo : state.historyUndo
    const record = { action, buffer: state.buffer, applied: false }
    if (from.length > 0) {
      const next = from.pop()
      to.push(state.buffer)
      state.buffer = next
      record.applied = true
    }
    state.historyActions.push(record)
    setDirty(state.buffer !== state.historySaved)
    render()
  }

  function onSave(requestId) {
    if (typeof state.buffer !== 'string') {
      post('shell/save-content', { text: '' }, requestId)
      return
    }
    state.saveCount += 1
    const marker =
      fixtureMode === 'append'
        ? `\n[fixture append ${state.saveCount}]`
        : `\n[fixture save ${state.saveCount}]`
    state.buffer += marker
    state.pendingSaveBuffer = state.buffer
    post('plugin/save-content', { text: state.buffer }, requestId)
    render()
  }

  function onCommand(id, payload) {
    const command = payload && payload.command
    const args = payload && payload.args ? payload.args : null
    state.commands.push({ id, command, args })
    console.log('EXO_EDITOR command', id, command, args)
    if (command === 'fixture.timeout') {
      // Deliberately never answer so the ten-second timeout is observable.
      render()
      return
    }
    if (command === 'fixture.fail') {
      post('plugin/command-result', { ok: false, message: 'Fixture command failed' }, id)
    } else {
      post('plugin/command-result', { ok: true }, id)
    }
    render()
  }

  function onSaveResult(payload) {
    state.saveResult = payload
    if (payload && payload.ok) {
      if (fixtureMode === 'history') {
        state.historySaved = state.pendingSaveBuffer ?? state.buffer
        state.pendingSaveBuffer = null
        setDirty(state.buffer !== state.historySaved)
      } else {
        state.dirty = false
        post('plugin/dirty', { dirty: false })
      }
    }
    render()
  }

  function onDispose(payload) {
    if (fixtureMode === 'neverack') {
      state.disposed = 'ignored'
      render()
      return
    }
    state.disposed = payload && payload.reason ? payload.reason : 'closed'
    state.phase = 'disposed'
    render()
    post('plugin/dispose-ack', {})
  }

  window.addEventListener('message', (event) => {
    if (!host) return
    if (event.source !== parent) return
    // A same-origin sandboxed frame reports "null"; the cross-origin fixture
    // reports the shell origin it was told to post to.
    if (event.origin !== host && event.origin !== 'null') return
    const data = event.data
    if (!data || data.exo !== 1) return
    console.log('EXO_EDITOR message', data.type)
    switch (data.type) {
      case 'shell/init':
        onInit(data.payload || {})
        break
      case 'shell/file-content':
        onContent(data.payload || {})
        break
      case 'shell/files-selected':
        onFileSelected(data.payload || {})
        break
      case 'shell/list-result':
        onListResult(data.replyTo, data.payload || {})
        break
      case 'shell/mkdir-result':
      case 'shell/write-result':
      case 'shell/delete-result':
      case 'shell/stat-result':
        if (onFileOperationResult(data.type, data.replyTo, data.payload || {})) break
        break
      case 'shell/request-save':
        onSave(data.id)
        break
      case 'shell/save-result':
        onSaveResult(data.payload)
        break
      case 'shell/undo':
        onHistory('undo')
        break
      case 'shell/redo':
        onHistory('redo')
        break
      case 'shell/file-changed':
        state.external = data.payload
        if (data.payload && data.payload.kind === 'renamed' && state.file) {
          state.file = Object.assign({}, state.file, { path: data.payload.path })
        }
        if (data.payload && data.payload.kind !== 'deleted') {
          // Simulate a local edit so a later save exercises the conflict path.
          state.buffer = `${state.buffer || ''}\n[fixture local edit]`
          state.dirty = true
          post('plugin/dirty', { dirty: true })
          if (fixtureMode === 'events') {
            // Re-read so the following save uses the new base version.
            requestFile(`read-external-${state.reads.length + 1}`)
          }
        }
        render()
        break
      case 'shell/subscribed':
        onSubscribed(data.payload || {})
        break
      case 'shell/published':
        onPublished(data.payload || {})
        break
      case 'shell/event':
        onEvent(data.payload || {})
        break
      case 'shell/command':
        onCommand(data.id, data.payload || {})
        break
      case 'shell/dispose':
        onDispose(data.payload)
        break
      case 'shell/error':
        state.errors.push(Object.assign({ replyTo: data.replyTo || null }, data.payload || {}))
        render()
        if (onFileOperationError(data.replyTo, data.payload || {})) break
        if (fixtureMode === 'list' && isListProbe(data.replyTo)) nextListProbe()
        break
    }
  })

  if (fixtureMode === 'picker') {
    const pick = document.getElementById('pick')
    if (pick) pick.addEventListener('click', pickFiles)
  }

  if (fixtureMode === 'local-events') {
    const publish = document.getElementById('publish')
    if (publish) publish.addEventListener('click', publishLocal)
  }

  if (fixtureMode === 'files') {
    const run = document.getElementById('files-run')
    if (run) run.addEventListener('click', runFileChecks)
    const concurrent = document.getElementById('files-concurrent')
    if (concurrent) concurrent.addEventListener('click', runConcurrentFileChecks)
    const quota = document.getElementById('files-quota')
    if (quota) quota.addEventListener('click', runQuotaFileChecks)
  }

  render()
  post('plugin/ready', { protocolVersion: '1', sessionId }, undefined, undefined)
})()
