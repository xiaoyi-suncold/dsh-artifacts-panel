import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SOURCE = await fs.readFile(path.join(HERE, '..', 'client.js'), 'utf8')

function loadPluginForTesting() {
  let definition
  const storage = new Map()
  const react = new Proxy({
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
  }, {
    get(target, property) {
      if (property in target) return target[property]
      return function inertHook() { return undefined }
    },
  })
  const window = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null },
      setItem(key, value) { storage.set(key, String(value)) },
      removeItem(key) { storage.delete(key) },
    },
    addEventListener() {},
    removeEventListener() {},
    setInterval() { return 0 },
    clearInterval() {},
    setTimeout,
    clearTimeout,
  }
  vm.runInNewContext(SOURCE, { window, document: undefined, console, URL, Blob, setTimeout, clearTimeout })
  assert.ok(definition && typeof definition.factory === 'function')
  const plugin = definition.factory(function require(name) {
    if (name === 'react') return react
    throw new Error('unexpected client require: ' + name)
  })
  return { plugin, storage }
}

const { plugin } = loadPluginForTesting()
const client = plugin.__testing

test('client defaults to a compact files-only view with turns first and auto-open on', () => {
  assert.equal(client.DEFAULT_SETTINGS.settingsVersion, 3)
  assert.equal(client.DEFAULT_SETTINGS.showReplies, false)
  assert.equal(client.DEFAULT_SETTINGS.defaultDimension, 'turns')
  assert.equal(client.DEFAULT_SETTINGS.autoOpenSidebar, true)
  assert.equal(client.normalizeSettings(undefined).showReplies, false)
  assert.equal(client.normalizeSettings(undefined).defaultDimension, 'turns')
  assert.equal(client.resolveDimension({ tasks: [{ id: 't1' }] }, [{ runId: 'r1' }], 'auto'), 'turns')
  assert.equal(client.resolveDimension({ tasks: [{ id: 't1' }] }, [], 'tasks'), 'tasks')
  assert.equal(client.resolveDimension({}, [{ runId: 'r1' }], 'runs'), 'runs')
})

test('settings v2 migrate to files-only defaults while preserving appearance and content choices', () => {
  const migrated = client.normalizeSettings({
    settingsVersion: 2,
    fontScale: 1.25,
    density: 'compact',
    themeMode: 'dark',
    accentColor: 'blue',
    showReplies: true,
    showDocs: false,
    showImages: true,
    showFiles: true,
    hideTurnsWithoutArtifacts: true,
    ignoreKeywords: 'custom keyword',
    defaultDimension: 'auto',
    autoOpenSidebar: false,
    pageSize: 50,
  })
  assert.equal(migrated.settingsVersion, 3)
  assert.equal(migrated.showReplies, false)
  assert.equal(migrated.hideTurnsWithoutArtifacts, false)
  assert.equal(migrated.defaultDimension, 'turns')
  assert.equal(migrated.autoOpenSidebar, true)
  assert.equal(migrated.fontScale, 1.25)
  assert.equal(migrated.density, 'compact')
  assert.equal(migrated.themeMode, 'dark')
  assert.equal(migrated.accentColor, 'blue')
  assert.equal(migrated.showDocs, false)
  assert.equal(migrated.ignoreKeywords, 'custom keyword')
  assert.equal(migrated.pageSize, 50)

  const explicit = client.normalizeSettings({
    settingsVersion: 3,
    showReplies: true,
    autoOpenSidebar: false,
    defaultDimension: 'tasks',
  })
  assert.equal(explicit.showReplies, true)
  assert.equal(explicit.autoOpenSidebar, false)
  assert.equal(explicit.defaultDimension, 'tasks')
})

test('deliverable classification includes explicit handoffs and formal output formats only', () => {
  for (const file of [
    { path: 'C:/out/report.docx', source: 'produced' },
    { path: 'C:/out/table.xlsx', source: 'produced' },
    { path: 'C:/out/slides.pptx', source: 'produced' },
    { path: 'C:/out/release.zip', source: 'produced' },
    { path: 'C:/out/tool.exe', source: 'produced' },
    { path: 'C:/out/spec.pdf', source: 'produced' },
    { path: 'C:/out/design.step', source: 'produced' },
    { path: 'C:/out/screenshot.png', source: 'presented' },
    { path: 'C:/out/README.md', source: 'presented' },
  ]) assert.equal(client.isDeliverableFile(file), true, file.path)

  for (const file of [
    { path: 'C:/work/client.js', source: 'produced' },
    { path: 'C:/work/tool.ps1', source: 'produced' },
    { path: 'C:/work/screenshot.png', source: 'produced' },
    { path: 'C:/work/notes.md', source: 'produced' },
    { path: 'C:/work/debug.log', source: 'produced' },
    null,
  ]) assert.equal(client.isDeliverableFile(file), false, file && file.path)
})

const sampleTurns = [
  { turn: 1, reply: '交付了一个 DOCX 和 EXE', files: [
    { path: 'C:/out/report.docx', name: 'report.docx', kind: 'file', source: 'presented' },
    { path: 'C:/out/tool.exe', name: 'tool.exe', kind: 'file', source: 'produced' },
    { path: 'C:/work/draft.md', name: 'draft.md', kind: 'doc', source: 'produced' },
  ] },
  { turn: 2, reply: '这是一段只有文字的最终回复', files: [] },
  { turn: 3, reply: '实现完成', files: [
    { path: 'C:/work/client.js', name: 'client.js', kind: 'file', source: 'produced' },
    { path: 'C:/work/screenshot.png', name: 'screenshot.png', kind: 'image', source: 'produced' },
  ] },
  { turn: 4, reply: '', files: [
    { path: 'C:/out/table.xlsx', name: 'table.xlsx', kind: 'file', source: 'produced' },
  ] },
]
const quietSettings = {
  ...client.DEFAULT_SETTINGS,
  hideShortReplies: false,
  ignoreKeywords: '',
}

test('default deliverables filter shows files not text turns, and deliverables hide replies even when replies are enabled', () => {
  const defaults = client.selectVisibleTurns(sampleTurns, { settings: quietSettings, filter: 'deliverables' })
  const plain = (value) => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(defaults.map((turn) => turn.turn)), [4, 1])
  assert.ok(defaults.every((turn) => turn.reply === ''))
  assert.deepEqual(plain(defaults.find((turn) => turn.turn === 1).files.map((file) => file.name)), ['report.docx', 'tool.exe'])

  const repliesOn = { ...quietSettings, showReplies: true }
  const allWithReplies = client.selectVisibleTurns(sampleTurns, { settings: repliesOn, filter: 'all' })
  assert.deepEqual(plain(allWithReplies.map((turn) => turn.turn)), [4, 3, 2, 1])
  assert.notEqual(allWithReplies.find((turn) => turn.turn === 2).reply, '')
  assert.equal(allWithReplies.find((turn) => turn.turn === 3).reply, '实现完成')

  const deliverablesWithReplies = client.selectVisibleTurns(sampleTurns, { settings: repliesOn, filter: 'deliverables' })
  assert.deepEqual(plain(deliverablesWithReplies.map((turn) => turn.turn)), [4, 1])
  assert.ok(deliverablesWithReplies.every((turn) => turn.reply === ''))
  assert.equal(client.selectVisibleTurns(sampleTurns, { settings: quietSettings }).length, 3)
})

test('run grouping places main-session deliverables first under their new label', () => {
  const options = {
    dimension: 'runs',
    turns: [{ turn: 1, files: [{ path: 'C:/out/final.zip', kind: 'file', source: 'produced' }] }],
    team: { tasks: [], members: [] },
    runs: [{ runId: 'r1', name: '子代理运行', status: 'running', agents: [{ childId: 'c1', label: 'worker', phase: 'default' }] }],
    children: [{ id: 'c1', name: 'worker' }],
    childRows: {},
    settings: quietSettings,
    hiddenSet: new Set(),
    filter: 'deliverables',
    query: '',
    showSubagents: true,
    showUnassigned: true,
    labels: { unassigned: '主会话产物' },
  }
  const groups = client.buildGroups(options)
  assert.equal(groups[0].kind, 'unassigned')
  assert.equal(groups[0].title, '主会话产物')
  assert.deepEqual(JSON.parse(JSON.stringify(groups[0].rows.map((row) => path.basename(row.path)))), ['final.zip'])
  assert.equal(groups[1].kind, 'run')
  assert.ok(groups[1].key.startsWith('run:'))
})

test('local.5 file list flattens turns, drops reply-only turns, and keeps one row per artifact path', () => {
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const turns = [
    { turn: 8, reply: '只有文字', files: [] },
    { turn: 7, reply: '本轮总结', files: [
      { path: 'C:/out/report.docx', name: 'report.docx', kind: 'doc', source: 'presented', time: 100 },
      { path: 'C:/out/shot.png', name: 'shot.png', kind: 'image', source: 'presented', time: 100 },
    ] },
    { turn: 6, reply: '', files: [
      { path: 'C:/out/report.docx', name: 'report.docx', kind: 'doc', source: 'produced', time: 90 },
      { path: 'C:/out/tool.zip', name: 'tool.zip', kind: 'file', source: 'presented', time: 90 },
    ] },
  ]
  const rows = plain(client.flattenArtifactRows(turns))
  assert.deepEqual(rows.map((row) => row.name), ['report.docx', 'shot.png', 'tool.zip'])
  assert.deepEqual(rows.map((row) => row.turn), [7, 7, 6])
  assert.equal(rows[0].source, 'presented')
  assert.deepEqual(plain(client.flattenArtifactRows([])), [])
  assert.deepEqual(plain(client.flattenArtifactRows([null, { turn: 2, files: [null, { name: 'no-path' }] }])), [])
})

test('local.5 grouped views flatten only artifact rows, deduplicated across groups', () => {
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const groups = [
    { kind: 'unassigned', title: '主会话产物', rows: [
      { path: 'C:/out/a.xlsx', name: 'a.xlsx', kind: 'file', turn: 3 },
      { path: 'C:/out/shared.pdf', name: 'shared.pdf', kind: 'doc', turn: 3 },
    ] },
    { kind: 'run', title: '子代理运行', rows: [
      { path: 'C:/out/shared.pdf', name: 'shared.pdf', kind: 'doc', turn: 2, childId: 'c1' },
      { path: 'C:/out/b.exe', name: 'b.exe', kind: 'file', turn: 2, childId: 'c1' },
    ] },
  ]
  assert.deepEqual(plain(client.flattenArtifactGroups(groups).map((row) => row.name)), ['a.xlsx', 'shared.pdf', 'b.exe'])
  assert.deepEqual(plain(client.flattenArtifactGroups([])), [])
})

test('local.5 sidebar chrome hides transcript surfaces and uses the unified artifacts title', () => {
  assert.match(SOURCE, /'title': '产物'/)
  assert.match(SOURCE, /ap-page-simple/)
  assert.match(SOURCE, /className: 'ap-grid ap-simple-list'/)
  assert.match(SOURCE, /\.ap-page\.ap-page-simple \.ap-sub,\.ap-page\.ap-page-simple \.ap-title-actions,\.ap-page\.ap-page-simple \.ap-onboard/)
  assert.match(SOURCE, /\.ap-page\.ap-page-simple \.ap-card-path,\.ap-page\.ap-page-simple \.ap-card-desc,\.ap-page\.ap-page-simple \.ap-card-meta\{display:none!important\}/)
})

test('local.6 prefers rc4 desktopFiles for availability and path actions', async () => {
  const calls = []
  const plain = (value) => JSON.parse(JSON.stringify(value))
  let available = true
  const ctx = {
    remote: {
      desktopFiles: {
        canOpen() {
          calls.push('desktop.canOpen')
          return Promise.resolve({ ok: true, value: available })
        },
        open(request) {
          calls.push({ method: 'desktop.open', request })
          return Promise.resolve({ ok: true, value: { opened: true } })
        },
      },
      session: {
        canOpenWorkspacePath() {
          calls.push('legacy.canOpenWorkspacePath')
          return true
        },
        openWorkspacePath() {
          calls.push('legacy.openWorkspacePath')
          return { opened: true }
        },
      },
    },
  }
  assert.equal(typeof client.workspacePathRemote(ctx).open, 'function')
  assert.equal(await client.probeWorkspacePathCapability(ctx), true)
  assert.equal(await client.openWorkspacePathCapability(ctx, 'C:/out/report.docx', 'reveal'), true)
  assert.equal(await client.openWorkspacePathCapability(ctx, 'C:/out/report.docx', 'open'), true)
  assert.deepEqual(plain(calls), [
    'desktop.canOpen',
    { method: 'desktop.open', request: { path: 'C:/out/report.docx', action: 'reveal' } },
    { method: 'desktop.open', request: { path: 'C:/out/report.docx' } },
  ])

  available = false
  assert.equal(await client.probeWorkspacePathCapability(ctx), false)
})

test('local.6 desktop probe and open failures are reported without throwing at the gate', async () => {
  const rejecting = { remote: { desktopFiles: {
    canOpen() { return Promise.reject(new Error('offline')) },
    open() { return Promise.reject(new Error('open failed')) },
  } } }
  assert.equal(await client.probeWorkspacePathCapability(rejecting), false)
  await assert.rejects(client.openWorkspacePathCapability(rejecting, 'C:/out/a.zip', 'reveal'), /open failed/)

  const refused = { remote: { desktopFiles: {
    canOpen() { return Promise.resolve({ ok: true, value: true }) },
    open() { return Promise.resolve({ ok: false, error: { message: 'Path has no verified Host path' } }) },
  } } }
  await assert.rejects(client.openWorkspacePathCapability(refused, 'C:/elsewhere/a.zip', 'reveal'), /verified Host path/)

  const missing = { remote: {} }
  assert.equal(await client.probeWorkspacePathCapability(missing), false)
  await assert.rejects(client.openWorkspacePathCapability(missing, 'C:/out/a.zip', 'open'), /UNAVAILABLE/)
})

test('local.6 keeps legacy workspace path hosts working as fallback', async () => {
  const calls = []
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const ctx = { remote: { session: {
    canOpenWorkspacePath() {
      calls.push('canOpen')
      return Promise.resolve({ ok: true, value: true })
    },
    openWorkspacePath(request) {
      calls.push(request)
      return Promise.resolve({ ok: true, opened: true })
    },
  } } }
  assert.equal(await client.probeWorkspacePathCapability(ctx), true)
  assert.equal(await client.openWorkspacePathCapability(ctx, 'C:/out/a.zip', 'reveal'), true)
  assert.deepEqual(plain(calls), ['canOpen', { path: 'C:/out/a.zip', action: 'reveal' }])
})

test('local.6 context menu shows folder actions only when both capability and desktop probe succeed', () => {
  const t = (key) => key
  assert.ok(plugin.inject.includes('remote.desktopFiles'))
  const options = {
    caps: { workspacePath: true, desktop: true, saveAs: true },
    absolutePath: true,
    download: true,
    changeIndex: -1,
    prefs: { starred: false, hidden: false },
  }
  const ids = client.artifactMenuModel(t, options).map((item) => item.id)
  assert.ok(ids.includes('reveal'))
  assert.ok(ids.includes('open'))
  for (const override of [
    { caps: { ...options.caps, desktop: false } },
    { caps: { ...options.caps, workspacePath: false } },
    { absolutePath: false },
  ]) {
    const hidden = client.artifactMenuModel(t, { ...options, ...override }).map((item) => item.id)
    assert.equal(hidden.includes('reveal'), false)
    assert.equal(hidden.includes('open'), false)
  }
  assert.match(SOURCE, /'action\.reveal': '在文件夹中显示'/)
  assert.match(SOURCE, /'action\.reveal': 'Show in folder'/)
  assert.doesNotMatch(SOURCE, /'action\.reveal': 'Reveal in Finder'/)
  assert.match(SOURCE, /'file\.actionFailed': '文件操作失败：文件可能已移动，或当前宿主无权访问该路径'/)
})

test('local.7 compact options popover stays above its transparent backdrop', () => {
  assert.equal(typeof client.CSS, 'string')
  const rules = client.CSS.split('\n').filter(Boolean)
  const zIndexFor = (rule) => {
    const match = rule.match(/z-index:(\d+)/)
    return match ? Number(match[1]) : null
  }
  const backdrop = rules.find((rule) => rule.startsWith('.ap-menu-backdrop-card{'))
  assert.ok(backdrop, 'backdrop rule should exist')
  const backdropZ = zIndexFor(backdrop)
  assert.equal(backdropZ, 33)

  const compactPanel = rules.filter((rule) => rule.startsWith('.ap-page.ap-page-simple .ap-moremenu-panel{'))
  assert.equal(compactPanel.length, 1)
  const panelZ = zIndexFor(compactPanel[0])
  assert.equal(panelZ, 36)
  assert.ok(panelZ > backdropZ, 'compact options panel must be clickable above the backdrop')
  assert.doesNotMatch(compactPanel[0], /z-index:9(?:\D|$)/)
})
