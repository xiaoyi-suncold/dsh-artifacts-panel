import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  INDEX_ROUTE_INDEX,
  INDEX_ROUTE_PREFIX,
  INDEX_ROUTE_REBUILD,
  createArtifactIndexer,
  createIndexRouteHandler,
  registerIndexRoutes,
  validateIndexDocument,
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
