import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  Config,
  INDEX_ROUTE_INDEX,
  INDEX_ROUTE_PREFIX,
  INDEX_ROUTE_REBUILD,
  apply,
  createArtifactIndexer,
  createEmptyState,
  createIndexRouteHandler,
  foldArtifactState,
  registerIndexRoutes,
  resolveDefaultIndexDir,
  resolveIndexDir,
  validateIndexDocument,
  validateSessionDocument,
} from '../index.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

class MockResponse {
  constructor() {
    this.statusCode = 0
    this.headers = {}
    this.body = ''
    this.finished = new Promise((resolve) => { this.resolveFinished = resolve })
  }

  writeHead(status, headers) {
    this.statusCode = status
    this.headers = headers || {}
    return this
  }

  end(chunk) {
    if (chunk !== undefined) this.body += String(chunk)
    this.resolveFinished()
  }
}

function createLogger(entries = []) {
  const method = (level) => (...args) => {
    entries.push({ level, text: args.map((arg) => (arg && arg.stack) || String(arg)).join(' ') })
  }
  return {
    entries,
    logger: { debug: method('debug'), info: method('info'), warn: method('warn'), error: method('error') },
  }
}

test('index directory prefers DSH_HOME, then explicit indexDir, then ~/.dsh', () => {
  const homeDir = path.join(os.tmpdir(), 'artifacts-panel-home')
  const dshHome = path.join(os.tmpdir(), 'artifacts-panel-dsh-home')
  const configuredDir = path.join(os.tmpdir(), 'artifacts-panel-configured')
  const productionHome = path.join(os.homedir(), '.dsh', 'artifacts-panel', 'index')

  assert.equal(
    resolveIndexDir({ DSH_HOME: dshHome }, configuredDir, homeDir),
    path.join(dshHome, 'artifacts-panel', 'index'),
  )
  assert.equal(
    resolveIndexDir({ DSH_HOME: '  ' }, configuredDir, homeDir),
    path.resolve(configuredDir),
  )
  assert.equal(
    resolveIndexDir({ DSH_HOME: 'relative-home' }, configuredDir, homeDir),
    path.resolve(configuredDir),
  )
  assert.equal(
    resolveIndexDir({}, 'relative-index', homeDir),
    path.join(homeDir, '.dsh', 'artifacts-panel', 'index'),
  )
  assert.equal(
    resolveIndexDir({}, '', homeDir),
    path.join(homeDir, '.dsh', 'artifacts-panel', 'index'),
  )
  assert.equal(
    resolveDefaultIndexDir({ DSH_HOME: dshHome }),
    path.join(dshHome, 'artifacts-panel', 'index'),
  )
  assert.equal(resolveIndexDir({}), productionHome)
  assert.equal(resolveDefaultIndexDir({}), productionHome)
  assert.equal(resolveIndexDir({ DSH_HOME: '  ' }, '   ', homeDir), path.join(homeDir, '.dsh', 'artifacts-panel', 'index'))
  assert.equal(resolveIndexDir({ DSH_HOME: '  ' + dshHome + '  ' }, configuredDir, homeDir), path.join(dshHome, 'artifacts-panel', 'index'))
  assert.equal(resolveIndexDir({}, '  ' + configuredDir + '  ', homeDir), path.resolve(configuredDir))
  assert.equal('indexDir' in Config({}), true)
  assert.equal(Config({ indexDir: configuredDir }).indexDir, configuredDir)
  const validated = Config['~standard'].validate({ indexDir: configuredDir })
  assert.equal(validated.value.indexDir, configuredDir)
})

test('apply resolves indexDir with whitespace and wires it into the indexer', async (t) => {
  const savedDshHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-apply-'))
  const configuredDir = path.join(root, 'explicit-index')
  const { entries, logger } = createLogger()
  const disposers = []
  let routeRegistrations = 0
  const routeCtx = {
    logger,
    get(name) {
      if (name === 'webServer') return { register() { routeRegistrations += 1; return () => {} } }
      if (name === 'connection') return {}
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
  const ctx = {
    logger,
    get() { return undefined },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    inject(dependencies, callback) { callback(routeCtx) },
  }
  t.after(async () => {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch (error) { /* already disposed */ }
    }
    if (savedDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = savedDshHome
    await fs.rm(root, { recursive: true, force: true })
  })

  apply(ctx, { promptGuidance: false, crossSessionIndex: true, indexDir: '  ' + configuredDir + '  ' })
  const resolvedDir = path.resolve(configuredDir)
  assert.ok(entries.some((entry) => entry.text === '[artifacts-index] artifact index directory: ' + resolvedDir))
  const deadline = Date.now() + 2000
  while (Date.now() < deadline) {
    try {
      await fs.access(path.join(resolvedDir, '.artifacts-panel-index'))
      await fs.access(path.join(resolvedDir, 'sessions'))
      break
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  assert.equal(await fs.readFile(path.join(resolvedDir, '.artifacts-panel-index'), 'utf8'), 'dsh-artifacts-panel index v1\n')
  assert.equal(routeRegistrations, 1)
})

test('unowned non-empty indexDir is refused and left untouched', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-foreign-'))
  const indexDir = path.join(root, 'foreign')
  const sessionsDir = path.join(indexDir, 'sessions')
  await fs.mkdir(sessionsDir, { recursive: true })
  const foreignIndex = '{"owner":"unrelated-tool","important":true}\n'
  const foreignSession = '{"keep":"do not delete"}\n'
  const foreignNote = 'notes\n'
  await fs.writeFile(path.join(indexDir, 'index.json'), foreignIndex)
  await fs.writeFile(path.join(sessionsDir, 'important.json'), foreignSession)
  await fs.writeFile(path.join(indexDir, 'notes.txt'), foreignNote)
  const { entries, logger } = createLogger()
  const ctx = { logger, get() { return undefined }, on() { return () => {} } }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, false)
  assert.equal(indexer.inspect().mode, 'projection')
  await indexer.rebuild()
  assert.ok(entries.some((entry) => entry.level === 'warn' && entry.text.includes('refusing unowned index directory')))
  assert.equal(await fs.readFile(path.join(indexDir, 'index.json'), 'utf8'), foreignIndex)
  assert.equal(await fs.readFile(path.join(sessionsDir, 'important.json'), 'utf8'), foreignSession)
  assert.equal(await fs.readFile(path.join(indexDir, 'notes.txt'), 'utf8'), foreignNote)
  await assert.rejects(fs.access(path.join(indexDir, '.artifacts-panel-index')))
})

test('unmarked legacy directory with a valid v1 index is adopted', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-legacy-'))
  const indexDir = path.join(root, 'index')
  await fs.mkdir(path.join(indexDir, 'sessions'), { recursive: true })
  const legacyText = JSON.stringify({
    v: 1,
    mode: 'persistent',
    generatedAt: 1,
    totals: { sessions: 0, files: 0, turns: 0 },
    backfill: { running: false, done: 0, total: 0 },
    sessions: {},
  })
  await fs.writeFile(path.join(indexDir, 'index.json'), legacyText)
  const { logger } = createLogger()
  const ctx = { logger, get() { return undefined }, on() { return () => {} } }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, true)
  assert.equal((await fs.readFile(path.join(indexDir, 'index.json'), 'utf8')), legacyText)
  assert.equal(await fs.readFile(path.join(indexDir, '.artifacts-panel-index'), 'utf8'), 'dsh-artifacts-panel index v1\n')
})

async function assertIndexRouteMissing(ctx, indexer) {
  const handler = createIndexRouteHandler(ctx, indexer)
  for (const url of [INDEX_ROUTE_INDEX, INDEX_ROUTE_PREFIX + '/sessions/foreign-session.json']) {
    const res = new MockResponse()
    await handler({ method: 'GET', url }, res)
    await res.finished
    assert.equal(res.statusCode, 404, url + ' must not be served from a refused directory')
    assert.deepEqual(JSON.parse(res.body), { error: 'ARTIFACTS_INDEX_MISSING' })
  }
}

test('unknown ownership markers and unmarked damaged indexes are refused without touching files', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-refuse-markers-'))
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })
  const cases = [
    { name: 'unknown-marker', marker: 'some-other-tool v9\n', index: null },
    { name: 'blank-marker', marker: ' \n', index: null },
    { name: 'damaged-index', marker: null, index: '{"v":1,"mode":"persistent","owner":"foreign"}\n' },
    { name: 'truncated-index', marker: null, index: '{"v":1,"sessions":{"x":' },
  ]
  for (const fixture of cases) {
    const indexDir = path.join(root, fixture.name)
    const sessionsDir = path.join(indexDir, 'sessions')
    await fs.mkdir(sessionsDir, { recursive: true })
    const foreignSession = '{"keep":"do not delete"}\n'
    if (fixture.marker !== null) await fs.writeFile(path.join(indexDir, '.artifacts-panel-index'), fixture.marker)
    if (fixture.index !== null) await fs.writeFile(path.join(indexDir, 'index.json'), fixture.index)
    await fs.writeFile(path.join(sessionsDir, 'foreign-session.json'), foreignSession)
    const { entries, logger } = createLogger()
    const ctx = { logger, get() { return undefined }, on() { return () => {} } }
    const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
    await indexer.start()
    assert.equal(indexer.inspect().writable, false, fixture.name)
    assert.equal(indexer.inspect().mode, 'projection', fixture.name)
    assert.equal(indexer.inspect().ownsDirectory, false, fixture.name)
    assert.equal(indexer.canReadDisk(), false, fixture.name)
    assert.equal(indexer.readIndexText(), null, fixture.name)
    assert.equal(indexer.readSessionText('foreign-session'), null, fixture.name)
    await assertIndexRouteMissing(ctx, indexer)
    assert.ok(entries.some((entry) => entry.level === 'warn' && entry.text.includes('refusing')), fixture.name)
    assert.equal(await fs.readFile(path.join(sessionsDir, 'foreign-session.json'), 'utf8'), foreignSession)
    if (fixture.marker !== null) {
      assert.equal(await fs.readFile(path.join(indexDir, '.artifacts-panel-index'), 'utf8'), fixture.marker)
    } else {
      await assert.rejects(fs.access(path.join(indexDir, '.artifacts-panel-index')))
    }
    if (fixture.index !== null) {
      assert.equal(await fs.readFile(path.join(indexDir, 'index.json'), 'utf8'), fixture.index)
    }
    indexer.dispose()
  }
})

test('sessions without index.json are refused and stay hidden from the route', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-shards-only-'))
  const indexDir = path.join(root, 'index')
  const sessionsDir = path.join(indexDir, 'sessions')
  await fs.mkdir(sessionsDir, { recursive: true })
  const foreignSession = '{"v":1,"sid":"foreign-session","rows":[]}\n'
  await fs.writeFile(path.join(sessionsDir, 'foreign-session.json'), foreignSession)
  const { entries, logger } = createLogger()
  const ctx = { logger, get() { return undefined }, on() { return () => {} } }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, false)
  assert.equal(indexer.inspect().mode, 'projection')
  assert.equal(indexer.inspect().ownsDirectory, false)
  assert.ok(entries.some((entry) => entry.level === 'warn' && entry.text.includes('sessions contains files not owned by artifacts-panel')))
  await assertIndexRouteMissing(ctx, indexer)
  assert.equal(await fs.readFile(path.join(sessionsDir, 'foreign-session.json'), 'utf8'), foreignSession)
  await assert.rejects(fs.access(path.join(indexDir, 'index.json')))
  await assert.rejects(fs.access(path.join(indexDir, '.artifacts-panel-index')))
})

test('valid legacy index keeps referenced shards, removes orphans, and is readable', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-legacy-shards-'))
  const indexDir = path.join(root, 'index')
  const sessionsDir = path.join(indexDir, 'sessions')
  await fs.mkdir(sessionsDir, { recursive: true })
  const legacyIndex = JSON.stringify({
    v: 1,
    mode: 'persistent',
    generatedAt: 1,
    totals: { sessions: 1, files: 1, turns: 1 },
    sessions: { keep: { t: 1, u: 1, c: 1, n: 1, a: 1, upd: 1 } },
  })
  const keepDoc = JSON.stringify({ v: 1, sid: 'keep', rows: [['C:/fixture/keep.md', 0, 'produced', 'doc', 12]] })
  const orphanDoc = JSON.stringify({ v: 1, sid: 'orphan', rows: [] })
  await fs.writeFile(path.join(indexDir, 'index.json'), legacyIndex)
  await fs.writeFile(path.join(sessionsDir, 'keep.json'), keepDoc)
  await fs.writeFile(path.join(sessionsDir, 'orphan.json'), orphanDoc)
  const { entries, logger } = createLogger()
  const ctx = { logger, get() { return undefined }, on() { return () => {} } }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, true)
  assert.equal(indexer.inspect().mode, 'persistent')
  assert.equal(indexer.inspect().ownsDirectory, true)
  assert.equal(indexer.canReadDisk(), true)
  assert.equal(await fs.readFile(path.join(indexDir, '.artifacts-panel-index'), 'utf8'), 'dsh-artifacts-panel index v1\n')
  assert.equal(await fs.readFile(path.join(sessionsDir, 'keep.json'), 'utf8'), keepDoc)
  await assert.rejects(fs.access(path.join(sessionsDir, 'orphan.json')))
  // Rows are not projected yet; the owned, writable route may fall back to disk.
  assert.equal(indexer.readSessionText('keep'), null)
  const handler = createIndexRouteHandler(ctx, indexer)
  const res = new MockResponse()
  await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/keep.json' }, res)
  await res.finished
  assert.equal(res.statusCode, 200)
  assert.equal(res.body, keepDoc)
  assert.ok(entries.some((entry) => entry.level === 'info' && entry.text.includes('removed orphan session file')) || entries.some((entry) => entry.text.includes('orphan')))
})

test('the public plaintext marker is an ownership declaration, not a forgery defense', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-public-marker-'))
  const indexDir = path.join(root, 'index')
  const sessionsDir = path.join(indexDir, 'sessions')
  await fs.mkdir(sessionsDir, { recursive: true })
  await fs.writeFile(path.join(indexDir, '.artifacts-panel-index'), 'dsh-artifacts-panel index v1\n')
  await fs.writeFile(path.join(sessionsDir, 'unreferenced.json'), '{"foreign":true}\n')
  const { logger } = createLogger()
  const ctx = { logger, get() { return undefined }, on() { return () => {} } }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, true)
  assert.equal(indexer.inspect().ownsDirectory, true)
  await assert.rejects(fs.access(path.join(sessionsDir, 'unreferenced.json')))
})

test('an owned directory keeps serving its in-memory projection after a write failure', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-projection-'))
  const indexDir = path.join(root, 'index')
  const base = 1700000000000
  const sid = 'sess-owned'
  const events = [
    {
      type: 'deliverables/presented',
      time: base + 1,
      data: { turn: 0, files: [{ path: 'C:/fixture/owned/projection.md', size: 12 }] },
    },
    { type: 'turn/end', time: base + 2, data: {} },
  ]
  const persistence = {
    async list() {
      return [{
        header: { id: sid, cwd: 'C:/fixture', createdAt: base },
        eventCount: events.length,
        sizeBytes: 100,
        formatStatus: 'current',
      }]
    },
    async open(requested) {
      if (requested !== sid) throw new Error('unexpected session ' + requested)
      return {
        header: { id: sid, cwd: 'C:/fixture', createdAt: base },
        async read(offset, limit) {
          return { events: events.slice(offset, offset + Math.min(limit, events.length)) }
        },
        async close() {},
      }
    },
  }
  const { logger } = createLogger()
  const ctx = {
    logger,
    get(name) {
      if (name === 'sessionPersistence') return persistence
      return undefined
    },
    on() {
      return () => {}
    },
  }
  const indexer = createArtifactIndexer(ctx, { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 })
  t.after(async () => {
    indexer.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  await indexer.start()
  assert.equal(indexer.inspect().writable, true)
  assert.equal(indexer.inspect().ownsDirectory, true)
  const rebuilt = await indexer.rebuild()
  assert.equal(rebuilt.sessions, 1)
  assert.equal(JSON.parse(indexer.readSessionText(sid).text).rows.length, 1)

  // Make the next atomic index.json replacement fail with an OS write error,
  // without touching the already-owned sessions/ directory or its rows.
  const indexFile = path.join(indexDir, 'index.json')
  await fs.rm(indexFile)
  await fs.mkdir(indexFile)
  await indexer.flushNow(true)

  assert.equal(indexer.inspect().writable, false)
  assert.equal(indexer.inspect().mode, 'projection')
  assert.equal(indexer.inspect().ownsDirectory, true)
  assert.equal(indexer.canReadDisk(), false)

  const liveIndex = indexer.readIndexText()
  assert.ok(liveIndex)
  const liveDocument = JSON.parse(liveIndex.text)
  assert.equal(liveDocument.mode, 'projection')
  assert.equal(liveDocument.totals.sessions, 1)
  assert.equal(liveDocument.totals.files, 1)
  const liveSession = indexer.readSessionText(sid)
  assert.ok(liveSession)
  assert.deepEqual(JSON.parse(liveSession.text).rows, [['C:/fixture/owned/projection.md', 0, 'presented', 'doc', 12]])

  // A disk-only shard must stay unreadable after persistence degrades, while
  // the in-memory index and its loaded rows remain available to the route.
  await fs.writeFile(path.join(indexDir, 'sessions', 'foreign-session.json'), '{"foreign":true}\n')
  const handler = createIndexRouteHandler(ctx, indexer)
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(res.body, liveIndex.text)
    assert.equal(JSON.parse(res.body).mode, 'projection')
  }
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/' + sid + '.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(res.body, liveSession.text)
  }
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/foreign-session.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 404)
    assert.deepEqual(JSON.parse(res.body), { error: 'ARTIFACTS_INDEX_MISSING' })
  }
})

test('a restarted index still opens referenced but unloaded shards after persistence degrades', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-restart-projection-'))
  const indexDir = path.join(root, 'index')
  const base = 1700000000000
  const sid = 'sess-restart'
  const events = [
    {
      type: 'deliverables/presented',
      time: base + 1,
      data: { turn: 0, files: [{ path: 'C:/fixture/restart/out.md', size: 34 }] },
    },
    { type: 'turn/end', time: base + 2, data: {} },
  ]
  const persistence = {
    async list() {
      return [{
        header: { id: sid, cwd: 'C:/fixture', createdAt: base },
        eventCount: events.length,
        sizeBytes: 200,
        formatStatus: 'current',
      }]
    },
    async open(requested) {
      if (requested !== sid) throw new Error('unexpected session ' + requested)
      return {
        header: { id: sid, cwd: 'C:/fixture', createdAt: base },
        async read(offset, limit) {
          return { events: events.slice(offset, offset + Math.min(limit, events.length)) }
        },
        async close() {},
      }
    },
  }
  function makeContext() {
    const { logger } = createLogger()
    return {
      logger,
      get(name) {
        if (name === 'sessionPersistence') return persistence
        return undefined
      },
      on() {
        return () => {}
      },
    }
  }
  const options = { indexDir, autoBackfill: false, migrateLegacy: false, writeDelay: 0 }
  const first = createArtifactIndexer(makeContext(), options)
  t.after(async () => {
    first.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })
  await first.start()
  const rebuilt = await first.rebuild()
  assert.equal(rebuilt.sessions, 1)
  first.dispose()

  // Second instance models a Host restart: only index metadata is loaded.
  const ctx = makeContext()
  const restarted = createArtifactIndexer(ctx, options)
  t.after(() => restarted.dispose())
  await restarted.start()
  await restarted.backfill()
  assert.equal(restarted.inspect().document.backfill.done, 1)
  assert.equal(restarted.inspect().rowsBySid.has(sid), false)
  assert.equal(Object.prototype.hasOwnProperty.call(restarted.inspect().document.sessions, sid), true)
  assert.equal(restarted.canReadOwnedShard(sid), true)
  assert.equal(restarted.readSessionText(sid), null)

  const handler = createIndexRouteHandler(ctx, restarted)
  const expectedPath = 'C:/fixture/restart/out.md'
  async function assertShardOpen() {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/' + sid + '.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    const rows = JSON.parse(res.body).rows
    assert.equal(rows.length, 1)
    assert.equal(rows[0][0], expectedPath)
    assert.equal(rows[0][2], 'presented')
    assert.equal(rows[0][3], 'doc')
  }
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/' + sid + '.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
  }
  await assertShardOpen()

  // Degrade persistence after the restart; the loaded metadata still lists sid.
  const indexFile = path.join(indexDir, 'index.json')
  await fs.rm(indexFile)
  await fs.mkdir(indexFile)
  await restarted.flushNow(true)
  assert.equal(restarted.inspect().writable, false)
  assert.equal(restarted.inspect().mode, 'projection')
  assert.equal(restarted.inspect().ownsDirectory, true)
  assert.equal(restarted.inspect().rowsBySid.has(sid), false)
  assert.equal(restarted.canReadDisk(), false)
  assert.equal(restarted.canReadOwnedShard(sid), true)
  assert.equal(restarted.readSessionText(sid), null)
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    const live = JSON.parse(res.body)
    assert.equal(live.mode, 'projection')
    assert.ok(live.sessions[sid])
  }
  await assertShardOpen()

  await fs.writeFile(path.join(indexDir, 'sessions', 'foreign-session.json'), '{"foreign":true}\n')
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/foreign-session.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 404)
    assert.deepEqual(JSON.parse(res.body), { error: 'ARTIFACTS_INDEX_MISSING' })
  }
})

test('rc4 route registration uses native auth policy and needs no requestRejection', async (t) => {
  const registered = []
  const { entries, logger } = createLogger()
  let effectDispose = null
  const webServer = {
    register(route) {
      registered.push(route)
      return () => {}
    },
  }
  // rc4's Connection has no requestRejection method.
  const connection = Object.freeze({})
  const ctx = {
    get(name) {
      if (name === 'webServer') return webServer
      if (name === 'connection') return connection
      return undefined
    },
    effect(callback) {
      effectDispose = callback()
    },
    logger,
  }
  const stubIndexer = {
    readIndexText: () => ({ text: '{"v":1}', version: 'v1' }),
    readSessionText: () => null,
    getIndexDir: () => path.join(os.tmpdir(), 'artifacts-panel-route-stub'),
    rebuild: async () => ({ rebuilt: true, sessions: 0 }),
  }

  assert.equal(registerIndexRoutes(ctx, stubIndexer), true)
  assert.equal(registered.length, 1)
  const route = registered[0]
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, INDEX_ROUTE_PREFIX)
  assert.equal(route.auth, 'required')
  assert.equal(typeof route.handler, 'function')
  assert.equal(typeof effectDispose, 'function')
  assert.deepEqual(entries.filter((entry) => entry.level !== 'info'), [])

  const handler = route.handler

  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(res.body, '{"v":1}')
    assert.equal(res.headers['content-type'], 'application/json; charset=utf-8')
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
    assert.equal(res.headers.etag, '"v1"')
  }
  {
    const res = new MockResponse()
    await handler({ method: 'HEAD', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(res.body, '')
    assert.equal(res.headers.etag, '"v1"')
  }
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: '/artifacts-panel/sessions/..%2Fsecret.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 404)
    assert.deepEqual(JSON.parse(res.body), { error: 'ARTIFACTS_INDEX_MISSING' })
  }
  {
    const res = new MockResponse()
    await handler({ method: 'GET', url: '/artifacts-panel/not-a-route' }, res)
    await res.finished
    assert.equal(res.statusCode, 404)
  }
  {
    const res = new MockResponse()
    await handler({ method: 'PUT', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 405)
    assert.equal(res.headers.allow, 'GET, HEAD, POST')
  }
  {
    let rebuildCalled = 0
    const rebuildIndexer = {
      ...stubIndexer,
      rebuild() {
        rebuildCalled += 1
        return new Promise(() => {})
      },
    }
    const rebuildHandler = createIndexRouteHandler(ctx, rebuildIndexer)
    const res = new MockResponse()
    await rebuildHandler({ method: 'POST', url: INDEX_ROUTE_REBUILD }, res)
    await res.finished
    assert.equal(res.statusCode, 202)
    assert.deepEqual(JSON.parse(res.body), { ok: true, rebuilding: true })
    assert.equal(rebuildCalled, 1)
  }
  {
    const noConnection = { ...ctx, get: (name) => (name === 'webServer' ? webServer : undefined) }
    assert.equal(registerIndexRoutes(noConnection, stubIndexer), false)
    assert.equal(registered.length, 1)
  }
})

test('default index caps retain 650+ sessions, long rows, and large indexes', { timeout: 60000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-panel-test-'))
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })
  const indexDir = path.join(root, 'index')
  const longCwd = 'C:/workspaces/' + 'project/'.repeat(220)
  const base = 1700000000000
  const ordinaryCount = 650
  const heavyCount = 350
  const syntheticGiantBytes = 40 * 1024 * 1024
  const store = new Map()

  for (let index = 0; index < ordinaryCount; index += 1) {
    const sid = 'sess-' + String(index).padStart(4, '0')
    store.set(sid, {
      header: { id: sid, cwd: longCwd, createdAt: base + index },
      eventCount: 2,
      sizeBytes: 200 + index,
      formatStatus: 'current',
      events: [
        {
          type: 'deliverables/presented',
          time: base + index * 2,
          data: { turn: 0, files: [{ path: 'C:/fixture/' + sid + '/out.md', size: 123 }] },
        },
        { type: 'turn/end', time: base + index * 2 + 1, data: {} },
      ],
    })
  }
  {
    const sid = 'sess-heavy'
    const files = Array.from({ length: heavyCount }, (_, index) => ({
      path: 'C:/fixture/heavy/art-' + String(index).padStart(3, '0') + '.md',
      size: index + 1,
    }))
    store.set(sid, {
      header: { id: sid, cwd: longCwd, createdAt: base + 10000 },
      eventCount: 2,
      sizeBytes: 300,
      formatStatus: 'current',
      events: [
        { type: 'deliverables/presented', time: base + 10001, data: { turn: 0, files } },
        { type: 'turn/end', time: base + 10002, data: {} },
      ],
    })
  }
  {
    const sid = 'sess-giant'
    store.set(sid, {
      header: { id: sid, cwd: longCwd, createdAt: base + 20000 },
      eventCount: 2,
      sizeBytes: syntheticGiantBytes,
      formatStatus: 'current',
      events: [
        {
          type: 'deliverables/presented',
          time: base + 20001,
          data: { turn: 0, files: [{ path: 'C:/fixture/giant/out.txt', size: 1 }] },
        },
        { type: 'turn/end', time: base + 20002, data: {} },
      ],
    })
  }
  store.set('sess-not-current', {
    header: { id: 'sess-not-current', cwd: longCwd, createdAt: base + 30000 },
    eventCount: 1,
    sizeBytes: 10,
    formatStatus: 'legacy',
    events: [],
  })
  store.set('bad/sid', {
    header: { id: 'bad/sid', cwd: longCwd, createdAt: base + 30001 },
    eventCount: 1,
    sizeBytes: 10,
    formatStatus: 'current',
    events: [],
  })

  const expectedSessions = ordinaryCount + 2
  const expectedFiles = ordinaryCount + heavyCount + 1
  const expectedTurns = expectedSessions
  const persistence = {
    async list() {
      return Array.from(store.values()).map((snapshot) => ({
        header: snapshot.header,
        eventCount: snapshot.eventCount,
        sizeBytes: snapshot.sizeBytes,
        formatStatus: snapshot.formatStatus,
      }))
    },
    async open(sid) {
      const snapshot = store.get(sid)
      if (!snapshot) throw new Error('missing fixture ' + sid)
      return {
        header: snapshot.header,
        async read(offset, limit) {
          return { events: snapshot.events.slice(offset, offset + Math.min(limit, snapshot.events.length)) }
        },
        async close() {},
      }
    },
  }
  const { entries, logger } = createLogger()
  const ctx = {
    get(name) {
      if (name === 'sessionPersistence') return persistence
      return undefined
    },
    on() {
      return () => {}
    },
    logger,
  }
  const options = {
    indexDir,
    autoBackfill: false,
    migrateLegacy: false,
    writeDelay: 0,
  }
  const indexer = createArtifactIndexer(ctx, options)
  t.after(() => indexer.dispose())

  await indexer.start()
  const rebuilt = await indexer.rebuild()
  assert.equal(rebuilt.rebuilt, true)
  assert.equal(rebuilt.sessions, expectedSessions)

  const indexFile = path.join(indexDir, 'index.json')
  const indexStat = await fs.stat(indexFile)
  assert.ok(indexStat.size > 512 * 1024, 'fixture index must exceed the old 512 KiB cap')
  const indexText = await fs.readFile(indexFile, 'utf8')
  const indexDoc = JSON.parse(indexText)
  validateIndexDocument(indexDoc)
  assert.equal(indexDoc.totals.sessions, expectedSessions)
  assert.equal(indexDoc.totals.files, expectedFiles)
  assert.equal(indexDoc.totals.turns, expectedTurns)
  assert.equal(Object.keys(indexDoc.sessions).length, expectedSessions)
  assert.equal(indexDoc.sessions['sess-heavy'].c, heavyCount)
  assert.ok(indexDoc.sessions['sess-heavy'].c > 300, 'heavy session must exceed the old 300 row cap')
  assert.ok(indexDoc.sessions['sess-giant'], 'snapshot larger than the old 32 MiB backfill cap must remain indexable')
  assert.ok(indexDoc.sessions['sess-0000'], 'oldest ordinary session must not be evicted')
  assert.equal(indexDoc.sessions['sess-not-current'], undefined)
  assert.equal(indexDoc.sessions['bad/sid'], undefined)
  assert.deepEqual(indexDoc.backfill, {
    running: false,
    done: expectedSessions,
    total: expectedSessions,
    finishedAt: indexDoc.backfill.finishedAt,
  })

  const sessionNames = await fs.readdir(path.join(indexDir, 'sessions'))
  assert.equal(sessionNames.filter((name) => name.endsWith('.json')).length, expectedSessions)
  assert.equal(sessionNames.filter((name) => name.includes('.bad.')).length, 0)

  const heavy = indexer.readSessionText('sess-heavy')
  assert.ok(heavy)
  const heavyRows = JSON.parse(heavy.text).rows
  assert.equal(heavyRows.length, heavyCount)
  assert.equal(heavyRows[0][0], 'C:/fixture/heavy/art-000.md')
  assert.equal(heavyRows[heavyCount - 1][0], 'C:/fixture/heavy/art-349.md')
  assert.equal(indexer.readSessionText('sess-9999'), null)

  const routeHandler = createIndexRouteHandler(ctx, indexer)
  {
    const res = new MockResponse()
    await routeHandler({ method: 'GET', url: INDEX_ROUTE_INDEX }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(res.body, indexText)
    assert.equal(res.headers['content-type'], 'application/json; charset=utf-8')
    assert.ok(res.headers.etag.startsWith('"'))
  }
  {
    const res = new MockResponse()
    await routeHandler({ method: 'GET', url: INDEX_ROUTE_PREFIX + '/sessions/sess-heavy.json' }, res)
    await res.finished
    assert.equal(res.statusCode, 200)
    assert.equal(JSON.parse(res.body).rows.length, heavyCount)
  }

  const problemLogs = entries.filter((entry) => entry.level === 'warn' || entry.level === 'error')
  assert.deepEqual(problemLogs, [])
  assert.equal(entries.some((entry) => /evict|removed vanished|skipped session/i.test(entry.text)), false)
  assert.ok(entries.some((entry) => entry.text.includes('artifact index backfill finished: ' + expectedSessions + '/' + expectedSessions)))

  indexer.dispose()
  const restartLogs = createLogger()
  const restartCtx = { ...ctx, logger: restartLogs.logger }
  const restarted = createArtifactIndexer(restartCtx, options)
  t.after(() => restarted.dispose())
  await restarted.start()
  const reloaded = JSON.parse(restarted.readIndexText().text)
  assert.equal(reloaded.totals.sessions, expectedSessions)
  assert.equal(reloaded.totals.files, expectedFiles)
  assert.equal(reloaded.sessions['sess-heavy'].c, heavyCount)
  assert.deepEqual(restartLogs.entries.filter((entry) => entry.level === 'warn' || entry.level === 'error'), [])
  assert.equal(restartLogs.entries.some((entry) => /quarantin|removed orphan/i.test(entry.text)), false)
})

test('presented Office documents, archives and executables are indexed as deliverable files', () => {
  const files = [
    { path: 'C:/fixture/deliverables/report.docx', size: 101 },
    { path: 'C:/fixture/deliverables/table.xlsx', size: 202 },
    { path: 'C:/fixture/deliverables/slides.pptx', size: 303 },
    { path: 'C:\\fixture\\deliverables\\bundle.zip', size: 404 },
    { path: 'C:/fixture/deliverables/tool.exe', size: 505 },
    { path: 'C:/fixture/deliverables/notes.md', size: 606 },
    { path: 'C:/fixture/deliverables/spec.pdf', size: 707 },
  ]
  const state = foldArtifactState(createEmptyState('C:/fixture'), {
    type: 'deliverables/presented',
    time: 1700000000000,
    data: { turn: 2, files },
  })
  assert.equal(state.rows.length, files.length)
  assert.equal(state.updatedAt, 1700000000000)
  const docNames = new Set(['report.docx', 'notes.md', 'spec.pdf'])
  for (const row of state.rows) {
    assert.equal(row.turn, 2)
    assert.equal(row.source, 'presented')
    assert.equal(row.kind, docNames.has(path.basename(row.path)) ? 'doc' : 'file')
    assert.ok(files.some((file) => row.path.endsWith(path.basename(file.path)) && row.size === file.size))
  }
  assert.equal(new Set(state.rows.map((row) => path.basename(row.path))).size, files.length)
})

test('local.12 docx folds as kind=doc in the Host index (case and backslash paths included)', () => {
  const files = [
    { path: 'C:/out/report.docx', size: 101 },
    { path: 'C:\\out\\UPPER.DOCX', size: 202 },
    { path: 'C:/out/table.xlsx', size: 303 },
    { path: 'C:/out/notes.txt', size: 404 },
    { path: 'C:/out/shot.png', size: 505 },
  ]
  const state = foldArtifactState(createEmptyState('C:/out'), {
    type: 'deliverables/presented',
    time: 1700000000000,
    data: { turn: 1, files },
  })
  const byName = new Map(state.rows.map((row) => [path.basename(row.path).toLowerCase(), row]))
  assert.equal(byName.get('report.docx').kind, 'doc')
  assert.equal(byName.get('report.docx').source, 'presented')
  assert.equal(byName.get('upper.docx').kind, 'doc')
  assert.equal(byName.get('table.xlsx').kind, 'file')
  assert.equal(byName.get('notes.txt').kind, 'doc')
  assert.equal(byName.get('shot.png').kind, 'image')
  // Rows written with the new kind must pass shard validation.
  const shard = {
    v: 1,
    sid: 'sess-docx',
    rows: state.rows.map((row) => [row.path, row.turn, row.source, row.kind]),
  }
  assert.equal(validateSessionDocument(shard, 'sess-docx'), shard)
})

test('local.13 pdf and legacy office documents fold as kind=doc in the Host index', () => {
  const files = [
    { path: 'C:/out/spec.pdf', size: 101 },
    { path: 'C:\\out\\UPPER.PDF', size: 202 },
    { path: 'C:/out/legacy.doc', size: 303 },
    { path: 'C:/out/note.rtf', size: 404 },
    { path: 'C:/out/text.odt', size: 505 },
    { path: 'C:/out/wps.wps', size: 606 },
    { path: 'C:/out/table.xlsx', size: 707 },
    { path: 'C:/out/legacy.xls', size: 808 },
    { path: 'C:/out/slides.pptx', size: 909 },
    { path: 'C:/out/legacy.ppt', size: 1010 },
    { path: 'C:/out/shot.png', size: 1111 },
  ]
  const state = foldArtifactState(createEmptyState('C:/out'), {
    type: 'deliverables/presented',
    time: 1700000000000,
    data: { turn: 1, files },
  })
  const byName = new Map(state.rows.map((row) => [path.basename(row.path).toLowerCase(), row]))
  for (const name of ['spec.pdf', 'upper.pdf', 'legacy.doc', 'note.rtf', 'text.odt', 'wps.wps']) {
    assert.equal(byName.get(name).kind, 'doc', name)
    assert.equal(byName.get(name).source, 'presented', name)
  }
  for (const name of ['table.xlsx', 'legacy.xls', 'slides.pptx', 'legacy.ppt']) {
    assert.equal(byName.get(name).kind, 'file', name)
  }
  assert.equal(byName.get('shot.png').kind, 'image')
  // Rows written with the new kind must pass shard validation.
  const shard = {
    v: 1,
    sid: 'sess-pdf',
    rows: state.rows.map((row) => [row.path, row.turn, row.source, row.kind]),
  }
  assert.equal(validateSessionDocument(shard, 'sess-pdf'), shard)
})
