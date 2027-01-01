# Changelog

## 0.2.1-local.13 — 2027-01-02

- **PDF 与旧版办公文档归入文档类**：Host 侧 `index.js` 的 `DOC_EXTENSIONS` 与浏览器侧 `client.js` 的 `DOC_EXT` 同步加入 `pdf`、`doc`、`rtf`、`odt`、`wps`，`kindOf()` / `fileKind()` 对这些扩展名（大小写、正反斜杠路径均按小写扩展名判断）返回 `doc`。`xls`/`xlsx`/`ppt`/`pptx`/`ods`/`odp` 有意保持 `file` 不变；`DELIVERABLE_EXT` 原本已含这些扩展名，交付物判定不变。
- **历史索引需重建一次**：已写入分片且 `row[3]` 为 `file` 的 PDF/旧版文档行不会因代码更新自动改写（`indexOneSession` 对事件数未变的会话直接跳过）；重启 DSH 让 Host 加载新 `index.js` 后，在面板设置页点「重建索引 → 立即重建」（`POST /artifacts-panel/rebuild`，返回 202 后异步全量重扫，只重建引用，不触碰产物文件），历史分片里的 PDF 行才会以 `kind:"doc"` 重写。
- **不改事件模型**：索引仍只收录 `deliverables/presented` 事件与 `write`/`edit` 类工具产出的文件；由 `pwsh` 跑脚本生成、会话里从未调用 `present` 的 PDF 不会进索引，重建也不会凭空出现。
- **回归测试**：`test/client.test.mjs` 新增 local.13 用例（`pdf`/`PDF`/反斜杠路径、`doc`/`rtf`/`odt`/`wps` 判 `doc`；`xlsx`/`xls`/`pptx`/`ppt`/`ods`/`odp` 仍为 `file`；`png` 仍为 `image`；`foldSession` 后按 `doc`/`file` 过滤）；`test/index.test.mjs` 新增 local.13 用例（`presented` 折叠 → `doc`/`file`/`image` 与分片校验），原有 local.11/local.12 与「presented Office documents…」用例的 PDF 期望同步更新。
- **版本**：`package.json` 升至 `0.2.1-local.13`。未改索引格式、路由、依赖、`node_modules`、profile 配置；未重装、未提交或推送。

## 0.2.1-local.12 — 2027-01-01

- **Host 侧 `docx` 归入文档类**：`index.js` 的 `DOC_EXTENSIONS` 加入 `docx`，`kindOf()` 对 `.docx`（大小写、正反斜杠路径均按扩展名小写判断）返回 `doc`。与 `local.11` 的浏览器侧 `DOC_EXT` 对齐，写入索引分片的 `row[3]` 因此为 `doc`，侧栏「文档」筛选和「交付物」计数不再把 Word 报告算成泛化「文件」。
- **历史索引需重建一次**：已写入分片的 `kind:"file"` 不会因代码更新自动改写；`indexOneSession` 对事件数未变的会话直接跳过。升级后需重启 DSH 让 Host 加载新 `index.js`，再在面板设置页点「重建索引 → 立即重建」（`POST /artifacts-panel/rebuild`，返回 202 后异步全量重扫，只重建引用，不触碰产物文件）。
- **不改变的事件模型**：索引仍只收录 `deliverables/presented` 事件与 `write`/`edit` 类工具产出的文件；由 `pwsh` 跑脚本生成、会话里从未调用 `present` 的 docx 不会进索引，重建也不会凭空出现——需在对应会话里补一次 `present` 交付。
- **回归测试**：`test/index.test.mjs` 新增 local.12 用例（`presented` 折叠 docx → `doc`、大写/反斜杠路径、`xlsx` 仍为 `file`、`png` 仍为 `image`、新 kind 通过 `validateSessionDocument` 分片校验）；原有「presented Office documents…」用例的期望同步更新。
- **版本**：`package.json` 升至 `0.2.1-local.12`。未改 `client.js`、索引格式、路由、依赖、`node_modules`、profile 配置；未重装、未提交或推送。

## 0.2.1-local.11 — 2027-01-01

- **把 `docx` 归入文档类**：浏览器侧 `client.js` 的 `DOC_EXT` 加入 `docx`，`fileKind()` 对 `.docx` 返回 `doc`，Word 报告在侧栏「内容类型」里归到「文档」而不是泛化的「文件」；`DELIVERABLE_EXT` 原本已含 `docx`，交付物判定不变。
- **导出 `fileKind` 到 `__testing`**，供 `test/client.test.mjs` 做归类回归；`test/client.test.mjs` 新增 local.11 测试，覆盖大小写/反斜杠路径、`xlsx`/`pdf` 保持 `file`、`png` 仍为 `image`，以及 `foldSession` 折叠 `presented` docx 后按 `doc` 过滤、隐藏文档时一并移除。
- **未改**：`index.js`（Host 侧 `DOC_EXTENSIONS` 仍不含 `docx`）、索引格式、路由、依赖、`node_modules`、profile 配置；未重装、未重启、未提交或推送。已有索引分片里已写入的 docx 行仍是 `kind:"file"`，要归到「文档」需后续同步 Host 侧 `DOC_EXTENSIONS` 并重建索引。

## 0.2.1-local.10 — 2026-12-30

- **修复紧凑侧栏「更多」弹层滚轮第一下就把弹层关掉**：`local.9` 让弹层自身可以 `overflow-y:auto`，但面板里还有一个捕获阶段的 `window.addEventListener('scroll', onViewportChange, true)`，本意是卡片右键菜单随视口滚动关闭；弹层内部滚动也会触发它，第一下滚轮就 `setMoreOpen(false)`，看起来像「滑动不了」。现在 `onViewportChange(event)` 先判断事件目标是否在 `morePanelRef.current` 内，在内则直接返回，不关弹层也不关卡片菜单；弹层外的滚动与 `resize` 仍照旧关闭两层。
- **新增纯函数** `isScrollInsidePanel(target, panel)`（导出到 `__testing`）：目标即弹层本身或其任意后代返回 true；目标/弹层缺失、`contains` 抛错均返回 false。
- **回归测试**：`test/client.test.mjs` 新增 local.10 测试，覆盖 `isScrollInsidePanel` 的边界，并断言守卫在 `setMoreOpen(false)` 之前执行。
- **未改**：`index.js`、索引格式、路由、依赖、`node_modules`、profile 配置；未重装、未提交或推送。

## 0.2.1-local.9 — 2026-12-29

- **修复紧凑侧栏「更多」弹层底部被截断、无法向下滚动**：`.ap-page.ap-page-simple .ap-moremenu-panel` 的 `max-height` 由 `min(76vh,38em)` 改为 `min(38em, calc(100dvh - 6.5em))`，按剩余视口/容器空间限制高度，弹层不再顶到可视区域之外，底部「设置」「侧栏操作」等条目恢复可达。
- **弹层自身可滚动且滚动不穿透**：`overflow:auto` 改为 `overflow-x:hidden;overflow-y:auto`，仅允许纵向滚动；追加 `overscroll-behavior:contain;scrollbar-width:thin`，滚动不链式传递给页面；保留 `z-index:36`，不破坏 `local.7` 的层级修复。
- **JS 内联钳制与 resize 重算**：弹层打开时测量其 top 与可视下边界（取 `window.innerHeight` 与最近裁剪祖先底部两者的较小值），将 `maxHeight` 内联钳制到可用高度；窗口 `resize` 时重算。
- **回归测试**：`test/client.test.mjs` 新增 local.9 测试，覆盖样式断言与钳制函数边界。
- **未改**：`index.js`、索引格式、路由、依赖、`node_modules`、profile 配置；未重装、未提交或推送。

## 0.2.1-local.8 — 2026-12-29

- **适配 DSH 0.4.0-rc.1（客户端）**：`workspaceFiles.read` 与 `readBytes` 改传 `{ path }` 位置对象，索引读取用绝对 `target`，另存/下载用 `resolveAgainst(cwd, path)` 的 `absolute`。仅当宿主以 `gateway/input-invalid` / `gateway/arguments-invalid` 明确拒绝位置对象时才回退旧的字符串形状，权限/不存在等真实错误不会被二次尝试掩盖。
- **保留 `.` 关联键**：核对 npm 上 DSH 0.3.0-rc.4 依赖的 `@deepseek-ai/cordis@4.2.1` 发现其 `Inject.resolve` 不做 `.`→`:` 规范化（只有 0.4 的 4.3.0 有 `normalizeServiceName`），把 `inject` 迁到 `:` 会让 0.3 宿主永远等不到服务、插件不加载。故 `inject` 维持 `remote.session` / `remote.workspaceFiles` / `remote.desktopFiles`：0.4 的 cordis 仍静默接受旧 `.` 键（官方升级指南明示），0.3 也照常工作；等 cordis 真正移除旧写法时再迁。
- **兼容范围**：`engines.dsh` 放宽到 `>=0.2.2-rc.2 <0.3.0 || >=0.3.0-rc.4 <0.5.0-0`，同时保留旧宿主；版本升至 `0.2.1-local.8`。
- **回归测试**：`test/client.test.mjs` 新增 `local.8` 两项（位置对象形状、旧形状回退与真实错误不重试），并断言 `inject` 仍是 `.` 键。`node --check client.js` 通过，`node --test test/index.test.mjs test/client.test.mjs` 共 28 项全部通过（13 项 Host + 15 项客户端）。
- **未改**：`index.js`（Host 侧零改动）、索引格式、路由、依赖、`node_modules`、profile 配置；未重装依赖。

## 0.2.1-local.7 — 2026-12-26

- **修复紧凑侧栏「更多」筛选弹层无法点击**：`local.6` 的紧凑布局给 `.ap-moremenu-panel` 设了 `z-index:9`，低于它自己的透明遮罩 `.ap-menu-backdrop-card` 的 `z-index:33`；点击选项时实际命中遮罩，弹层随即关闭，表现为「全部会话、文档、图片、排序、显示全部轮次」都点不了。现将紧凑弹层提到 `z-index:36`，其余布局、尺寸和交互逻辑不变。
- **回归测试**：`test/client.test.mjs` 新增 `local.7 compact options popover stays above its transparent backdrop`，读取插件实际导出的 `CSS`，断言遮罩为 33、紧凑弹层为 36 且高于遮罩、不再含旧的 `z-index:9`。
- **验证与版本**：版本升至 `0.2.1-local.7`。`node --check client.js` 通过，`node --test test/index.test.mjs test/client.test.mjs` 共 26 项全部通过（13 项 Host/索引 + 13 项客户端）。在运行中的 DSH Desktop `0.3.0-rc.4` 上重载渲染进程后实机逐项点击验证：「全部会话」「本会话」「文档」「图片」「文件」「全部」「交付物」「最新在前」「按名称」「默认」「显示全部轮次」均可点击，弹层保持打开且选中状态即时更新。未改 Host、索引格式、路由、依赖或安装方式，未重装、未提交或推送。

## 0.2.1-local.6 — 2026-12-23

- **修复 rc4 下的右键路径动作**：DSH `0.3.0-rc.4` 已移除旧的 `remote.session.canOpenWorkspacePath/openWorkspacePath`，改为 Host 的 `remote.desktopFiles`。客户端优先探测 `desktopFiles.canOpen()`，用 `desktopFiles.open({ path, action: 'reveal' })` 在资源管理器中显示并选中文件，用 `desktopFiles.open({ path })` 以默认应用打开；旧 remote 仅在仍存在时作为兼容回退。
- **恢复菜单并处理失败**：Windows 右键菜单重新出现「在文件夹中显示」和「用默认应用打开」，英文标签由历史遗留的 “Reveal in Finder” 改为 “Show in folder”。路径解析仍沿用会话 cwd，不能定位路径时保留原有提示；Host 返回错误时显示「文件操作失败：文件可能已移动，或当前宿主无权访问该路径」，不再静默吞掉。
- **修正 rc4 注入声明**：把 `remote.desktopFiles` 加入客户端 `inject`，确保 Cordis 会注入官方命名空间；仅写运行时探测不会生效。
- **验证与版本**：版本升至 `0.2.1-local.6`。`node --check client.js` 通过，回归测试 25 项全部通过（12 项 Host/索引 + 13 项客户端，其中 4 项新增：rc4 优先与参数形状、探测/打开失败、旧接口回退、菜单显示条件与注入声明）。实机仅重载渲染进程，确认右键菜单已出现两个新动作；另外直接调用 DSH 的 `revealNativePath` 验证 Windows 原生打开会定位到插件目录并选中 `README.md`。未改 Host、索引格式、路由、依赖或安装方式，未重装、未提交或推送。

## 0.2.1-local.5 — 2026-12-23

- **视觉收口为「只显示产物」**：右侧栏及产物主视图统一只显示「产物」标题；移除统计行、最终回复、轮次标题、任务/运行分组标题、路径、描述、类型/来源/轮次标签与新手引导，不再用卡片、时间线或分隔线包住文件。
- **扁平文件列表**：把可见产物压平成一列无边框的图标 + 文件名行；同一条路径跨轮次或分组重复出现时只保留最新一条，纯文字、无产物的轮次不再占位。点击一行仍打开原产物，悬停/聚焦显示收藏与更多操作，右键菜单、预览、下载、导出和主题语义色全部保留。
- **主界面只留标题、刷新、更多**：搜索、本会话/全部会话、轮次/任务/运行、内容类型、显示隐藏/全部轮次、排序和清除筛选全部移入右上角「更多」弹层；导出、设置、侧栏切换仍在同一弹层内。暗色/亮色/跟随 DSH、三档密度与字号倍率继续生效。
- **版本与回归**：版本升至 `0.2.1-local.5`，包描述同步为仅产物列表；`test/client.test.mjs` 新增压平去重、分组压平去重和精简界面结构断言。`node --test test/index.test.mjs test/client.test.mjs` 共 21 项全部通过；实测重载当前 DSH Desktop 渲染进程后，右侧栏显示 8 个交付文件、无统计/回复/路径/标签，更多弹层可打开且布局正常。未改 Host、索引格式、路由、依赖或安装方式，未提交或推送。

## 0.2.1-local.4 — 2026-12-23

- **紧凑侧栏与响应式重构（UI-1 / UI-2）**：修复 `--ap-fs-*` 字号映射，在默认 1.5 档下把右侧栏压到约 0.84× 宿主根字号，按钮与回复至少约 12px、元数据至少 11px，缩小回复与行距；标题/统计不再被裁切，视图与维度、刷新和更多在窄栏内对齐，筛选弹层与更多菜单按面板宽度铺开并滚动。
- **时间线替代叠框**：产物改为无外框的图标 + 名称/路径/说明/元数据列表行；更多菜单与筛选弹层去掉重复边框，保留悬停、键盘焦点、减少动效和主题变量。
- **默认只显示交付物**：默认筛选 `deliverables`，只保留 `presented` 显式交付或具有正式产出扩展名的文件（Office/PDF、归档、安装包、APK/IPA、CAD/3D 等）；默认 `showReplies=false`，交付物视图强制隐藏最终回复，无产物轮次也不占位。需要时切「全部」并手动打开「显示最终回复」。
- **默认按轮次且打开会话直接落到产物**：默认 `defaultDimension="turns"`，`auto` 兼容别名按轮次处理；`autoOpenSidebar` 默认开，并使用 rc4 的 `openTab(kind, { revealIfOpened: true })` 在右侧栏已有其他页面时前置产物页签。修复首次挂载时侧栏尚未 adopt 会话导致 `openTab()` 抛错后吞掉的问题：短暂重试直到成功，每个页面生命周期每会话只自动触发一次。
- **运行 / 任务分组的主会话优先**：主会话产物挪到分组数组首位、以「主会话产物 / Main session」命名并默认展开；子代理仍可展开，任务、运行两种维度保持独立。
- **设置迁移与文案**：`settingsVersion` 升为 3；旧设置一次性迁移到交付物视图默认值并保留字体、密度、主题、强调色、内容开关、关键词与分页选择；显式 v3 设置（例如主动开启回复或关闭自动打开）不再被覆盖。同步中英文设置、筛选标签「交付物 / Outputs」和新手引导。
- **回归测试与实机验收**：新增 `test/client.test.mjs`，覆盖默认值、旧设置迁移、交付物判定、回复隐藏、主会话分组优先；`test/index.test.mjs` 增加 Office/归档/可执行文件经 `present` 的索引用例。共 18 项全部通过；在运行中的 DSH Desktop `0.3.0-rc.4` 上仅重载渲染进程验证默认仅交付物、筛选弹层、运行分组和自动打开右侧产物页签。未改 Host 索引格式、路由、依赖或安装方式。

## 0.2.1-local.3 — 2026-12-23

- **索引目录不再静默落到系统临时目录**：解析顺序改为 `DSH_HOME` → 宿主侧插件配置 `indexDir` → `~/.dsh/artifacts-panel/index`。没有 `DSH_HOME` 的桌面 Host（包括直接从桌面快捷方式启动的实例）仍写入持久的用户 DSH 目录，不再受系统 TEMP 清理影响。
- **新增 `indexDir` 宿主配置**：仅接受绝对路径并去除首尾空白；相对路径或空白值会被忽略并按后续优先级回退，`DSH_HOME` 存在时仍优先于显式配置。插件启动日志继续打印最终采用的目录。
- **专用目录保护**：索引目录写入归属标记 `.artifacts-panel-index`；未标记的非空外来目录、内容未知或损坏的标记，以及未标记且 `index.json` 校验失败的目录一律拒绝，降级为内存模式且不读取、隔离或删除其中文件。无标记但含有效旧索引的目录会被接管并补写标记。该标记是明文的显式归属声明，只用于防误认，不防伪造。
- **拒绝目录不暴露路由**：归属校验未通过、目录不属于本插件时，索引路由返回 `404 ARTIFACTS_INDEX_MISSING`。本插件拥有的目录若启动成功、之后因写入失败降级为内存 `projection`，路由继续以 `200` 提供内存索引并带 `mode:"projection"` 供界面显示降级；已加载行直接来自内存，重启后尚未加载但被当前内存索引明确引用的自有分片允许只读回退（写失败不影响读取），未被当前索引引用的磁盘分片不读取。
- **旧目录恢复边界**：无 `index.json` 但 `sessions/` 非空的目录（例如旧版首次落盘中断，或手工删掉总索引）会被保守拒绝且不改文件；需移走原目录后重启重建。带有效 v1 总索引的旧目录仍会接管并保留被引用分片，只清理未被引用的孤儿分片。
- **文案与回归测试**：同步设置页中英文卸载清理说明、README 的配置/卸载目录规则与恢复边界；新增目录优先级/空白与回退、`Config['~standard'].validate`、`apply` 到索引器的目录接线、外来目录拒绝且不改文件、拒绝后路由返回 404、未知标记拒绝、合法旧目录接管并保留被引用分片、已拥有目录写入失败后内存 `projection` 仍经路由 `200` 提供且不读取未引用磁盘分片、跨实例重启后未加载的已引用分片在降级时仍可只读回退的测试。

## 0.2.1-local.2 — 2026-12-23

独立 fork 的首个功能修复版，基于 `0.2.1-local.1`（上游 `v0.2.1`，commit `098607c9a2e92e67991e2f0f08e0317ac0022e4f`）。保留上游 MIT 许可证，修改说明见 `NOTICE`。

- **修复 DSH 0.3.0-rc.4 索引路由**：移除对已不存在的 `connection.requestRejection` 的探测与调用；索引路由改用 rc4 WebServer 原生 `auth: 'required'`，由 Connection 的 `webserver/authorize` 完成来源与凭据校验。恢复 `/artifacts-panel/index.json`、会话分片与重建索引入口，仅经认证的同源请求可访问。
- **移除默认索引上限与静默驱逐**：不再默认限制 300 个会话、每会话 300 条、状态 1000 条、`index.json` 512KB、会话分片 256KB、路由回退 2MB 或回填 32MB。达到旧上限后，历史会话/条目不再被自动删除或裁剪；索引仍为 v1 格式并按会话分片，已有索引可直接读取，缺失的历史会话由下次回填补齐。
- **串行化索引落盘**：定时刷盘、实时事件与回填共用写入队列，回填结束强制落盘最终状态；避免无上限回填耗时超过写延迟时，较早的写入把 `backfill.running=true` 覆盖回最终索引。
- **同步元数据与文案**：版本升至 `0.2.1-local.2`；更新 README、设置页容量说明、fork 仓库地址，并加入 `NOTICE` 与独立仓库基线提交。
- **回归测试**：新增 `test/index.test.mjs`，覆盖 rc4 路由注册/响应，以及 650+ 会话、索引超过旧 512KB 上限、单会话 350 条、40MB 日志快照的保留与重启重载。

## 0.2.1-local.1 — 2026-12-23

本地兼容构建，基于上游 `v0.2.1`（commit `098607c9a2e92e67991e2f0f08e0317ac0022e4f`）。仅放宽 `engines.dsh` 以允许 DSH `0.3.0-rc.4` 安装，并修改本地版本号与补充兼容说明；上游插件代码、依赖与许可证未改。此版本不是上游正式发布，rc4 运行时兼容性以实装验证为准。

## 0.2.0 — 2026-11-12

首个公开仓库版本。产物面板把一次会话的最终回复、文档、图片与其他文件收进一个页面，并在右侧栏提供「产物」标签页。

- **产物面板**：会话顶部「产物」页签、右侧栏「产物」标签页与右下角「产物 N」迷你悬浮条共用同一套数据、卡片和筛选。
- **分组**：按轮次 / 任务 / 运行三种维度分组，「自动」优先任务、其次运行、最后轮次；任务与运行组可展开子代理产物，无法归属的进「未归属」组。
- **跨会话索引**：Host 后台回填并维护索引（只存会话 id、路径、轮次、来源、类型等引用），通过同源只读路由提供给浏览器；支持「重建索引」与三类失败降级。
- **阅读体验**：字号 0.8–2.5 倍、三档密度、跟随 DSH / 深色 / 浅色主题、6 种强调色；强制主题正文对比度按 WCAG AA 校验，并提供 `prefers-reduced-motion` 降级。
- **筛选与空态**：工具栏分「身份 / 筛选 / 动作」三区，「筛选▾」集中只看有产物、显示全部轮次、隐藏项、图片视图与排序；空态拆成首次使用、筛选后为空、出错三类。
- **导出与文件动作**：导出 Markdown 清单、会话 ZIP、复制全文 Markdown；卡片支持下载、另存为、在 Finder 中显示、复制路径，以及与官方改动评审页的深链。
- **图片与可达性**：图片筛选下可切列表 / 画廊，灯箱支持左右切换与 Esc 关闭；卡片、popover、抽屉、灯箱均补焦点陷阱与关闭回焦，路径中间省略保证长文件名可读。
- **发布整备**：包名改为 `dsh-artifacts-panel`，移除 `private`，补 `license` / `author` / `repository` / `homepage` / `bugs` / `engines`；移除写死的用户绝对路径，索引改由 Host 在 `$DSH_HOME/artifacts-panel/index/` 维护；`promptGuidance` 注入改为可选，宿主缺少 `systemPrompt` 时插件照常加载。
