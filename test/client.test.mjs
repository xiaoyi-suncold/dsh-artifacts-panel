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
  // DSH 0.4's cordis still normalizes the `.` keys; DSH 0.3 only knows them.
  for (const key of ['remote.session', 'remote.workspaceFiles', 'remote.desktopFiles']) {
    assert.ok(plugin.inject.includes(key), `missing inject key ${key}`)
  }
  for (const colon of ['remote:session', 'remote:workspaceFiles', 'remote:desktopFiles']) {
    assert.equal(plugin.inject.includes(colon), false, `colon-form key would hang DSH 0.3 cordis: ${colon}`)
  }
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

test('local.8 reads workspace files through the 0.4 WorkspaceLocation shape', async () => {
  const calls = []
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const remote = {
    read(sessionId, location, options, signal) {
      calls.push({ method: 'read', sessionId, location, options, hasSignal: signal !== undefined })
      return Promise.resolve({ ok: true, value: { offset: 1, text: '{"v":1}', lines: 1, eof: true } })
    },
    readBytes(sessionId, location, options, signal) {
      calls.push({ method: 'readBytes', sessionId, location, options, hasSignal: signal !== undefined })
      return Promise.resolve({ ok: true, value: { offset: 0, data: new Uint8Array([1, 2, 3]), eof: true } })
    },
  }
  const controller = new AbortController()
  const text = await client.readWorkspaceText(remote, 'sess-1', 'C:/idx/index.json', { offset: 1 }, controller.signal)
  assert.equal(text.text, '{"v":1}')
  const bytes = await client.readWorkspaceBytes(remote, 'sess-1', 'C:\\out\\report.docx', {}, controller.signal)
  assert.deepEqual(Array.from(bytes.data), [1, 2, 3])
  assert.deepEqual(plain(calls), [
    { method: 'read', sessionId: 'sess-1', location: { path: 'C:/idx/index.json' }, options: { offset: 1 }, hasSignal: true },
    { method: 'readBytes', sessionId: 'sess-1', location: { path: 'C:\\out\\report.docx' }, options: {}, hasSignal: true },
  ])
  assert.deepEqual(plain(client.workspaceLocation('C:/a/b.md')), { path: 'C:/a/b.md' })
})

test('local.8 falls back to the legacy string shape only when the host rejects the location shape', async () => {
  const calls = []
  const rejectingHost = {
    read(sessionId, location) {
      calls.push({ method: 'read', arg: location })
      if (typeof location !== 'string') {
        const error = new Error('wire field "location" failed boundary validation')
        error.code = 'gateway/input-invalid'
        return Promise.reject(error)
      }
      return Promise.resolve({ ok: true, value: { offset: 1, text: 'legacy', lines: 1, eof: true } })
    },
    readBytes(sessionId, location) {
      calls.push({ method: 'readBytes', arg: location })
      if (typeof location !== 'string') {
        return Promise.resolve({ ok: false, error: { code: 'gateway/input-invalid', message: 'wire field "location" failed boundary validation' } })
      }
      return Promise.resolve({ ok: true, value: { offset: 0, data: new Uint8Array([9]), eof: true } })
    },
  }
  assert.equal((await client.readWorkspaceText(rejectingHost, 's', 'C:/idx/index.json', { offset: 1 })).text, 'legacy')
  assert.deepEqual(Array.from((await client.readWorkspaceBytes(rejectingHost, 's', 'C:/out/a.bin', {})).data), [9])
  const plain = (value) => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(calls), [
    { method: 'read', arg: { path: 'C:/idx/index.json' } },
    { method: 'read', arg: 'C:/idx/index.json' },
    { method: 'readBytes', arg: { path: 'C:/out/a.bin' } },
    { method: 'readBytes', arg: 'C:/out/a.bin' },
  ])

  const deniedCalls = []
  const denyingHost = {
    read(sessionId, location) {
      deniedCalls.push(location)
      return Promise.resolve({ ok: false, error: { code: 'workspace-file/denied', message: 'EACCES: permission denied' } })
    },
  }
  await assert.rejects(client.readWorkspaceText(denyingHost, 's', 'C:/idx/index.json', { offset: 1 }), /EACCES/)
  assert.equal(deniedCalls.length, 1, 'non-shape errors must not trigger a second attempt')
  assert.equal(plain(deniedCalls[0]).path, 'C:/idx/index.json')
  assert.equal(client.isWorkspaceShapeRejected(new Error('EACCES: permission denied')), false)
  assert.equal(client.isWorkspaceShapeRejected({ code: 'gateway/arguments-invalid', message: 'bad args' }), true)
})

test('local.9 compact options panel scrolls inside the host pane height', () => {
  assert.equal(typeof client.CSS, 'string')
  const rules = client.CSS.split('\n').filter(Boolean)
  const compactPanels = rules.filter((rule) => rule.startsWith('.ap-page.ap-page-simple .ap-moremenu-panel{'))
  assert.equal(compactPanels.length, 1, 'compact options panel rule must be unique')
  const rule = compactPanels[0]
  assert.match(rule, /overflow-y:auto/)
  assert.match(rule, /overflow-x:hidden/)
  assert.doesNotMatch(rule, /overflow:auto/)
  assert.match(rule, /overscroll-behavior:contain/)
  assert.match(rule, /scrollbar-width:thin/)
  assert.match(rule, /max-height:min\(38em, calc\(100dvh - 6\.5em\)\)/)
  assert.match(rule, /100dvh/)
  assert.doesNotMatch(rule, /max-height:min\(76vh,38em\)/)
  const zIndexFor = (value) => {
    const match = value.match(/z-index:(\d+)/)
    return match ? Number(match[1]) : null
  }
  const backdrop = rules.find((value) => value.startsWith('.ap-menu-backdrop-card{'))
  assert.ok(backdrop, 'backdrop rule should exist')
  const backdropZ = zIndexFor(backdrop)
  const panelZ = zIndexFor(rule)
  assert.equal(backdropZ, 33)
  assert.equal(panelZ, 36)
  assert.ok(panelZ > backdropZ, 'options panel must stay above the transparent backdrop')
})

test('local.9 clampPanelMaxHeight caps the panel to the room below its top edge', () => {
  assert.equal(typeof client.clampPanelMaxHeight, 'function')
  // normal space: 800 - 200 - 12 = 588, below the 600 cap
  assert.equal(client.clampPanelMaxHeight(200, 800, 600), 588)
  // tight space below an ancestor bound: 500 - 380 - 12 = 108 -> floored by the 120px minimum
  assert.equal(client.clampPanelMaxHeight(380, 500, 600), 120)
  // tiny values never collapse the panel below the usable floor
  assert.equal(client.clampPanelMaxHeight(0, 10, 600), 120)
  assert.equal(client.clampPanelMaxHeight(-50, 40, 600), 120)
  // cap wins when there is plenty of room
  assert.equal(client.clampPanelMaxHeight(100, 2000, 600), 600)
  // fractional pixels are floored to whole px
  assert.equal(client.clampPanelMaxHeight(200.7, 800.9, 600), 588)
  // custom gap is honored
  assert.equal(client.clampPanelMaxHeight(200, 800, 600, 24), 576)
  // missing cap falls back to available room
  assert.equal(client.clampPanelMaxHeight(200, 800), 588)
  // non-finite inputs still leave a usable panel
  assert.equal(client.clampPanelMaxHeight(NaN, 800, 600), 120)
})

test('local.9 compact panel inline max-height is measured and cleared when closed', () => {
  assert.match(SOURCE, /morePanelRef = React\.useRef\(null\)/)
  assert.match(SOURCE, /ref: morePanelRef/)
  assert.match(SOURCE, /React\.useLayoutEffect\(/)
  assert.match(SOURCE, /addEventListener\('resize', applyClamp\)/)
  assert.match(SOURCE, /removeEventListener\('resize', applyClamp\)/)
  assert.match(SOURCE, /\[moreOpen\]\)/)
})

test('local.10 isScrollInsidePanel recognises the panel itself and its descendants only', () => {
  assert.equal(typeof client.isScrollInsidePanel, 'function')
  const child = { tag: 'child' }
  const grandChild = { tag: 'grandchild' }
  const outside = { tag: 'outside' }
  const panel = {
    contains(node) {
      return node === child || node === grandChild
    },
  }
  assert.equal(client.isScrollInsidePanel(panel, panel), true, 'the scrolling panel itself counts as inside')
  assert.equal(client.isScrollInsidePanel(child, panel), true, 'a direct child of the panel counts as inside')
  assert.equal(client.isScrollInsidePanel(grandChild, panel), true, 'a deeper descendant counts as inside')
  assert.equal(client.isScrollInsidePanel(outside, panel), false, 'an unrelated target is outside the panel')
  assert.equal(client.isScrollInsidePanel(null, panel), false, 'a missing target is never inside')
  assert.equal(client.isScrollInsidePanel(undefined, panel), false, 'an undefined target is never inside')
  assert.equal(client.isScrollInsidePanel(child, null), false, 'a missing panel is never inside')
  assert.equal(client.isScrollInsidePanel(child, {}), false, 'a panel without contains cannot claim the target')
  const throwing = { contains() { throw new Error('detached') } }
  assert.equal(client.isScrollInsidePanel(child, throwing), false, 'a throwing contains is treated as outside')
  const textNode = { nodeType: 3 }
  const plainPanel = { contains(node) { return node === textNode } }
  assert.equal(client.isScrollInsidePanel(textNode, plainPanel), true, 'a text node inside the panel counts as inside')
})

test('local.10 viewport scroll handler keeps the more popover open when the scroll comes from inside it', () => {
  assert.match(SOURCE, /function isScrollInsidePanel\(target, panel\) \{/)
  assert.match(SOURCE, /function onViewportChange\(event\) \{/)
  assert.match(SOURCE, /const insideMorePanel = isScrollInsidePanel\(event && event\.target, morePanelRef\.current\)/)
  assert.match(SOURCE, /if \(insideMorePanel\) return/)
  const handler = SOURCE.slice(SOURCE.indexOf('function onViewportChange(event) {'))
  const body = handler.slice(0, handler.indexOf('\n        }'))
  const guardAt = body.indexOf('if (insideMorePanel) return')
  const closeAt = body.indexOf('setMoreOpen(false)')
  assert.ok(guardAt !== -1 && closeAt !== -1, 'handler must guard the popover scroll before closing it')
  assert.ok(guardAt < closeAt, 'the inside-panel guard must run before setMoreOpen(false)')
  assert.ok(body.indexOf('setCardMenu(null)') > guardAt, 'scrolls inside the popover must not close the card menu either')
  assert.match(SOURCE, /window\.addEventListener\('scroll', onViewportChange, true\)/)
  assert.match(SOURCE, /window\.addEventListener\('resize', onViewportChange\)/)
  assert.match(SOURCE, /removeEventListener\('scroll', onViewportChange, true\)/)
  assert.match(SOURCE, /isScrollInsidePanel: isScrollInsidePanel,/)
})

test('local.11 docx files classify as doc, survive the doc filter and fold as presented deliverables', () => {
  assert.equal(client.fileKind('C:/out/report.docx'), 'doc')
  assert.equal(client.fileKind('C:/out/REPORT.DOCX'), 'doc')
  assert.equal(client.fileKind('C:\\out\\report.docx'), 'doc')
  assert.equal(client.fileKind('C:/out/table.xlsx'), 'file', 'other Office formats keep their existing kind')
  assert.equal(client.fileKind('C:/out/spec.pdf'), 'doc')
  assert.equal(client.fileKind('C:/out/shot.png'), 'image')
  assert.equal(client.fileKind('C:/work/notes.md'), 'doc')
  assert.equal(client.fileKind('C:/work/noext'), 'file')

  const folded = client.foldSession([
    { seq: 1, type: 'turn/start', time: 1000, data: { turn: 1 } },
    { seq: 2, type: 'deliverables/presented', time: 1001, data: { turn: 1, files: [{ path: 'C:/out/report.docx', description: '评审报告' }] } },
    { seq: 3, type: 'tool/call', time: 1002, data: { turn: 1, callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: 'C:/work/table.xlsx' }) } },
    { seq: 4, type: 'tool/result', time: 1003, data: { turn: 1, message: { source: { callId: 'c1' } } } },
  ], 'C:/work')
  assert.equal(folded.turns.length, 1)
  const byName = new Map(folded.turns[0].files.map((file) => [file.name, file]))
  const docx = byName.get('report.docx')
  assert.equal(docx.kind, 'doc')
  assert.equal(docx.source, 'presented')
  assert.equal(docx.description, '评审报告')
  assert.equal(client.isDeliverableFile(docx), true)
  assert.equal(byName.get('table.xlsx').kind, 'file', 'xlsx keeps the generic file kind')

  const plain = (value) => JSON.parse(JSON.stringify(value))
  const quiet = { settingsVersion: 3, showReplies: false, showDocs: true, showImages: true, showFiles: true, hideTurnsWithoutArtifacts: false, hideShortReplies: false }
  const docView = client.selectVisibleTurns(folded.turns, { settings: quiet, filter: 'doc' })
  assert.deepEqual(plain(docView.flatMap((turn) => turn.files.map((file) => file.name))), ['report.docx'])
  const deliverableView = client.selectVisibleTurns(folded.turns, { settings: quiet, filter: 'deliverables' })
  assert.deepEqual(plain(deliverableView.flatMap((turn) => turn.files.map((file) => file.name))).sort(), ['report.docx', 'table.xlsx'])
  const docsHidden = client.selectVisibleTurns(folded.turns, { settings: Object.assign({}, quiet, { showDocs: false }), filter: 'deliverables' })
  assert.deepEqual(plain(docsHidden.flatMap((turn) => turn.files.map((file) => file.name))), ['table.xlsx'], 'hiding docs removes docx too')
})

test('local.13 pdf and legacy office documents classify as doc on the client side', () => {
  for (const path of [
    'C:/out/spec.pdf',
    'C:/out/SPEC.PDF',
    'C:\\out\\report.Pdf',
    'C:/out/legacy.doc',
    'C:/out/note.rtf',
    'C:/out/text.odt',
    'C:/out/wps.wps',
    'C:/out/report.docx',
  ]) assert.equal(client.fileKind(path), 'doc', path)

  for (const path of [
    'C:/out/table.xlsx',
    'C:/out/legacy.xls',
    'C:/out/slides.pptx',
    'C:/out/legacy.ppt',
    'C:/out/sheet.ods',
    'C:/out/deck.odp',
    'C:/work/noext',
  ]) assert.equal(client.fileKind(path), 'file', path)
  assert.equal(client.fileKind('C:/out/shot.png'), 'image')

  const folded = client.foldSession([
    { seq: 1, type: 'turn/start', time: 1000, data: { turn: 1 } },
    { seq: 2, type: 'deliverables/presented', time: 1001, data: { turn: 1, files: [
      { path: 'C:/out/spec.pdf', description: '评审报告' },
      { path: 'C:/out/legacy.doc' },
    ] } },
    { seq: 3, type: 'tool/call', time: 1002, data: { turn: 1, callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: 'C:/work/table.xlsx' }) } },
    { seq: 4, type: 'tool/result', time: 1003, data: { turn: 1, message: { source: { callId: 'c1' } } } },
  ], 'C:/work')
  const byName = new Map(folded.turns[0].files.map((file) => [file.name, file]))
  assert.equal(byName.get('spec.pdf').kind, 'doc')
  assert.equal(byName.get('spec.pdf').source, 'presented')
  assert.equal(byName.get('spec.pdf').description, '评审报告')
  assert.equal(byName.get('legacy.doc').kind, 'doc')
  assert.equal(byName.get('table.xlsx').kind, 'file')
  assert.equal(client.isDeliverableFile(byName.get('spec.pdf')), true)

  const plain = (value) => JSON.parse(JSON.stringify(value))
  const quiet = { settingsVersion: 3, showReplies: false, showDocs: true, showImages: true, showFiles: true, hideTurnsWithoutArtifacts: false, hideShortReplies: false }
  const docView = client.selectVisibleTurns(folded.turns, { settings: quiet, filter: 'doc' })
  assert.deepEqual(plain(docView.flatMap((turn) => turn.files.map((file) => file.name))).sort(), ['legacy.doc', 'spec.pdf'])
  const fileView = client.selectVisibleTurns(folded.turns, { settings: quiet, filter: 'file' })
  assert.deepEqual(plain(fileView.flatMap((turn) => turn.files.map((file) => file.name))), ['table.xlsx'])
})
