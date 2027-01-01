# 产物面板（Artifacts panel）

![产物面板](icon.svg)

> **独立 fork · 本地 rc4 兼容构建（0.2.1-local.13）**
>
> 本仓库由 `xiaoyi-suncold` 维护，fork 自 [mingweima/dsh-artifacts-panel](https://github.com/mingweima/dsh-artifacts-panel) 的 `v0.2.1`（commit `098607c9a2e92e67991e2f0f08e0317ac0022e4f`）。上游作者 Mingwei Ma，原项目采用 MIT 许可证；原始 `LICENSE` 与版权声明保留不变，修改说明见 [NOTICE](NOTICE) 和 [CHANGELOG.md](CHANGELOG.md)。
>
> 本仓库**不是上游官方版本**，上游作者不为本 fork 的改动背书。`0.2.1-local.1` 仅调整 `package.json` 的版本号、`engines.dsh` 与仓库归属元数据，并补充本说明、NOTICE 和 CHANGELOG，插件源码与依赖保持上游原样。`0.2.1-local.2` 修复了 DSH `0.3.0-rc.4` 下的索引路由与默认索引上限；`0.2.1-local.3` 增加持久索引目录回退与显式 `indexDir` 配置；`0.2.1-local.4` 将界面收成紧凑的时间线并默认只列交付文件；`0.2.1-local.5` 将右侧栏收口为真正的「只显示产物」：只有标题、刷新、更多和一列去重后的产物文件；`0.2.1-local.6` 适配 rc4 的 `remote.desktopFiles`，恢复右键「在文件夹中显示」「用默认应用打开」并补显式失败提示；`0.2.1-local.7` 修复紧凑侧栏「更多」筛选弹层被透明遮罩盖住导致选项点不了的问题；`0.2.1-local.8` 适配 DSH `0.4.0-rc.1` 的 `workspaceFiles` 位置对象；`0.2.1-local.9` 修复紧凑侧栏「更多」弹层底部被截断、无法滚动的问题；`0.2.1-local.10` 修复弹层内滚轮第一下就被捕获阶段滚动监听关掉的问题；`0.2.1-local.11` 把 `docx` 归入文档类（`DOC_EXT`），并修正侧栏按扩展名分类时 Word 报告落入「文件」而非「文档」的问题；`0.2.1-local.12` 把同一规则同步到 Host 侧 `index.js` 的 `DOC_EXTENSIONS`，使索引分片里的 docx 行写为 `doc`，历史分片需在升级重启后重建一次索引；`0.2.1-local.13` 把 `pdf` 与旧版办公文档（`doc`/`rtf`/`odt`/`wps`）归入文档类，Host 与浏览器两侧同步修改，`xls`/`xlsx`/`ppt`/`pptx`/`ods`/`odp` 有意保持 `file`。变更明细见 [CHANGELOG.md](CHANGELOG.md)。

A DeepSeek Harness plugin that gathers everything a session produces — final replies, Markdown documents, images and other files — into one organized page plus a right-sidebar tab, so artifacts stop being buried by the next reply. Group by turn, team task or workflow run, browse a reference-only cross-session index, adjust theme and font size, and export or download. This independent fork targets DSH `>=0.2.2-rc.2 <0.3.0 || >=0.3.0-rc.4 <0.5.0-0`; MIT licensed.

在会话里集中查看和整理所有产物（最终回复、Markdown 文档、图片和其他文件）：顶部「产物」页签、右侧栏「产物」标签页和右下角迷你悬浮条共用同一套数据，本该被下一条回复冲掉的东西都能回看。

## 特性

- **只显示产物本身**：右侧栏只保留左上角「产物」标题、右上角刷新与「⋯」；下面是无外框、无分隔线的单列文件清单，每行只有类型图标和文件名。同一路径跨轮次/分组重复出现时只保留最新一条；纯文字轮次、最终回复、统计行、任务/运行标题、路径、描述、类型标签、来源标签和新手引导全部不再渲染。
- **主界面无工具栏**：搜索、本会话/全部会话、轮次/任务/运行、交付物/全部/文档/图片/文件、只显示有产物轮次、排序、清除筛选全部收进「⋯」弹层；需要时展开，日常默认就是干净的产物列表。
- **保留原操作能力**：点击一行仍打开原产物；悬停/聚焦显示收藏与更多按钮，右键菜单提供「在文件夹中显示」「用默认应用打开」、复制路径、下载、另存为等动作，导出 Markdown 清单、导出会话 ZIP、打开设置、切换右侧栏/全屏/分屏均可从行内或「⋯」到达。
- **跨会话索引仍在**：在「⋯」里可切「全部会话」，按工作区/会话浏览历史产物；索引只存引用，不存正文。
- **主题、密度与字号**：字号倍率、三档密度、跟随 DSH / 深色 / 浅色主题、6 种强调色继续生效。侧栏默认 1.5 档映射约 0.84× 宿主根字号，列表文字更接近系统原生侧栏；调大倍率仍可放大。
- **默认交付物范围**：默认仍只列 `present` 显式交付或带正式交付扩展名的文件；可在「⋯」的内容类型里切「全部」查看源码草稿。列表始终只渲染文件，不渲染最终回复正文。

## 截图

界面已按 `0.2.1-local.5` 收口为「只显示产物」：不是时间线，也不是卡片流，而是类似系统原生文件清单的安静列表；`local.6` 保持该界面并恢复 rc4 下的原生右键文件动作；`local.7` 修复「更多」筛选弹层的点击遮挡。截图、迭代记录与改动说明见 [docs/ui/README.md](docs/ui/README.md)。

## 安装

要求 DSH `>=0.2.2-rc.2 <0.3.0 || >=0.3.0-rc.4 <0.5.0-0`（见 `package.json` 的 `engines.dsh`）；本 fork 的 rc4 路线兼容 `0.3.0-rc.4` 与 `0.4.0-rc.1`。

### 方式一：直接从 GitHub 安装（推荐）

DSH 的安装框与命令行都接受 Git 规格，仓库根就是包根，clone 下来即用，无需构建：

- **图形界面**：Plugins → Add plugin → 填 `github:xiaoyi-suncold/dsh-artifacts-panel`
- **命令行**（Desktop 需先在应用菜单里装好 `dsh` 命令）：

```bash
dsh plugin --profile desktop add github:xiaoyi-suncold/dsh-artifacts-panel   # dsh web 用户把 desktop 换成 web
```

要锁定某个提交，在规格末尾加 `#<40 位 commit sha>`。

### 方式二：本地目录（开发自用，改文件即生效）

```bash
git clone https://github.com/xiaoyi-suncold/dsh-artifacts-panel.git
dsh plugin --profile desktop add /绝对路径/dsh-artifacts-panel
```

图形界面则填该目录的**绝对路径**（相对路径会被界面拒绝）。

> `--profile` 必须写在子命令之前，漏了会报 `error: --profile <name> is not specified`。安装/替换已装包后按提示刷新页面或重启 DSH；Host 部分在启动时加载。

## 用法

1. **打开面板**：进入会话时右侧栏会自动展开并切到「产物」页签（`autoOpenSidebar` 默认开；同一页面生命周期内每个会话触发一次，不会覆盖你之后手动选的页签）。也可从会话顶部「产物」页签、右侧栏「产物」标签页或右下角「产物 N」悬浮条打开。
2. **切视图**：顶部「本会话 | 全部会话」；默认按「轮次」，可切「任务」或「运行」。运行/任务分组里主会话产物优先置顶，子代理产物归在可展开的子组。
3. **分组 / 搜索 / 筛选**：顶栏紧凑排列视图、维度、搜索框、筛选入口、刷新与「更多」；「筛选」弹层里有交付物/全部/文档/图片/文件、只看有产物、显示全部轮次、显示最终回复、排序与清除筛选。默认是「交付物」，聊天文字不显示；切「全部」后正文也默认隐藏，手动开启「显示最终回复」才会出现。卡片上的 ☆ 收藏、⋯ 菜单包含打开、下载、另存为、复制路径、在 Finder 中显示、看改动等动作。
4. **导出**：⋯ 菜单 →「导出清单（Markdown）」「导出本会话产物包（ZIP）」「复制全文 Markdown」；运行时缺少对应能力时会按特性降级并在菜单里注明。
5. **设置**：顶栏「更多面板操作」（⋯）→「打开设置面板」打开内嵌设置抽屉，按「字号与密度 / 配色主题 / 收录内容 / 过滤噪音 / 分组与子代理 / 视图与悬浮条」六组排列；改动立即生效，保存在本机浏览器存储（`dsh-artifacts-panel.settings.v1`）。

## 设置项

以下键与默认值取自 `client.js` 的 `DEFAULT_SETTINGS`（`settingsVersion: 3` 为内部字段，不列出）。从旧版 `local.3` 或更早设置迁移时，首次会采用新的交付物视图默认值，同时保留用户已改过的字号、密度、主题、强调色、内容开关、关键词和分页大小；迁移后的显式选择会继续生效。

| 键 | 默认值 | 作用 |
| --- | --- | --- |
| `fontScale` | `1.5` | 字号倍率，0.8–2.5；紧凑侧栏映射 `max(0.82, 0.56×倍率)`，默认约 0.84×宿主字号；完整面板 `max(0.9, 0.72×倍率)`，默认约 1.08× |
| `density` | `"standard"` | 行距 / 密度：`compact` / `standard` / `relaxed` |
| `themeMode` | `"inherit"` | 主题：`inherit`（跟随 DSH）/ `dark` / `light` |
| `accentColor` | `"default"` | 强调色：`default` / `blue` / `amber` / `green` / `purple` / `rose` |
| `showReplies` | `false` | 收录每轮最终回复；仅在「全部」或非交付物视图生效，交付物视图始终不显示聊天文字 |
| `showDocs` | `true` | 收录文档（md / txt / json 等） |
| `showImages` | `true` | 收录图片 |
| `showFiles` | `true` | 收录其他文件 |
| `hideTurnsWithoutArtifacts` | `false` | 隐藏没有产物的轮次（即「只看有产物」） |
| `hideShortReplies` | `true` | 隐藏短回复，仅作用于没有产物的轮次 |
| `shortReplyThreshold` | `30` | 短回复阈值，0–200 字 |
| `ignoreKeywords` | `"总线无新消息,已处理到"` | 命中关键词的轮次默认隐藏，逗号分隔 |
| `pageSize` | `20` | 每页轮次：`10` / `20` / `50` / `all` |
| `defaultDimension` | `"turns"` | 默认分组维度：`turns` / `tasks` / `runs`；兼容值 `auto` 在本 fork 中等同 `turns` |
| `showSubagents` | `true` | 展开任务 / 运行组时拉取子会话产物 |
| `showUnassigned` | `true` | 显示无法归属的「未归属」组 |
| `crossSessionIndex` | `true` | 启用「全部会话」视图（仅浏览器侧开关；Host 侧写入由插件配置同名项控制） |
| `imageView` | `"list"` | 图片视图：`list` / `gallery`（仅图片筛选与轮次维度生效） |
| `showFloatingBar` | `true` | 显示右下角迷你悬浮条 |
| `autoOpenSidebar` | `true` | 打开或切回会话时展开右侧栏并把「产物」页签切到前台；同一页面生命周期内每个会话触发一次 |
| `renderMarkdown` | `true` | 渲染最终回复的 Markdown；关闭则显示原始源码（正文默认隐藏，手动开启显示后才生效） |

另有宿主侧插件配置（`index.js` 的 `Config`，改后需重启 DSH）：

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `promptGuidance` | `true` | 是否注入下方那段约 80 字的产物引导 |
| `crossSessionIndex` | `true` | 是否维护跨会话索引（关闭后「全部会话」不可用，「本会话」不受影响） |
| `indexDir` | `""` | 显式索引目录，必须是绝对路径，且应是**本插件专用目录**：插件会写入或覆盖其中的 `index.json`，并删除 `sessions/` 下未被当前索引引用的 `*.json`。解析优先级为 `DSH_HOME` → `indexDir` → `~/.dsh/artifacts-panel/index`，无效值会被忽略。未带插件归属标记的非空外来目录（或未标记且 `index.json` 校验失败的目录）会被拒绝，插件降级为内存模式且不改动其中文件 |

归属标记 `.artifacts-panel-index` 是明文的显式归属声明，只用于防误认，不防伪造；内容未知或损坏的标记同样会被拒绝。若旧目录缺失或损坏 `index.json`，即使 `sessions/` 里存有合法旧分片也会被保守拒绝且不改文件；需先移走原目录，再重启让插件重建索引。被拒绝的外来目录不会通过索引路由暴露任何文件（`GET /artifacts-panel/...` 返回 `404 ARTIFACTS_INDEX_MISSING`）。本插件拥有的目录若仅因后续写入失败降级为内存 `projection`，路由仍以 `200` 返回内存索引（含 `mode: "projection"`）供界面显示降级提示；已加载行来自内存，重启后尚未加载但被当前内存索引引用的自有分片允许只读回退，未被当前索引引用的分片（无论是否存在于磁盘）一律不读取。

## 会写入系统提示词（请先读这一条）

安装后，**所有 Agent 的每次会话都会多一段约 80 字的「产物引导」**，提示 Agent 用 `present` 显式交付产物（路径 + 说明），不改变其他行为。不需要时把宿主侧插件配置设为 `promptGuidance: false` 并重启 DSH；宿主没有 `systemPrompt` 服务时该段会自动跳过，插件照常加载。

## 数据与隐私

- **只读 DSH 自己的会话**：Host 通过 `sessionPersistence` 读取会话事件，不读取、不索引其他 agent 的数据，也不直接打开 `$DSH_HOME` 下的文件。
- **索引只存引用**：会话 id、文件路径、轮次、来源（`presented` / `produced`）、类型（`doc` / `image` / `file`），可选大小与 sha；不保存回复正文、描述或文件内容。索引目录按 `$DSH_HOME/artifacts-panel/index/` → 宿主配置的绝对 `indexDir` → `~/.dsh/artifacts-panel/index/` 解析，不再写入系统临时目录。
- **自动跳过噪音路径**：临时目录、隐藏文件、`node_modules`、`.git`、`*.log` 与索引自身目录。
- **交付物判定在浏览器侧完成**：索引和分片格式未改，仍只记录 `doc/image/file` 等引用。界面把来源为 `presented` 的文件，或扩展名属于 Office/PDF/演示文稿/表格/压缩包/可执行安装包/APK/IPA/CAE/三维打印等正式产出的文件标为交付物；未显式 `present` 的源码、脚本、日志、Markdown 笔记和截图草稿仍保留在「全部」中，但不会冒充交付物。

## 已知限制

- **只收三类来源**：`present` 的交付、成功的 `write` / `edit` / `str_replace_editor` 的 `meta.path`、`workspace/changes` 公告。**通过 bash、脚本等直接落盘的文件不会自动收录**，该轮会显示「无产物」徽标——这是收录范围的限制，不是面板坏了。
- **历史有事件窗口**：本会话视图每 3 秒轮询一次新事件，右上角刷新可手动拉取；首次加载受 DSH `remote.session.events` 约 400 条事件的窗口限制。较老的历史会话由 Host 的持久索引回填补齐。
- **索引默认不设容量上限**：本 fork 不再默认限制会话数、每会话条目数、索引体积或回填日志大小，也不会在达到上限后静默淘汰历史会话或裁剪条目。索引仍为 v1 格式（全局摘要 + 每会话分片）；旧索引里已被上游版本删除的会话不会凭空恢复，但会在下次回填时从 DSH 持久化的会话日志重新收录。单条路径长度仍限制 4096 字符；格式非 `current` 或宿主列不出的会话不参与回填。
- **`sha` 通常为空**：只有事件自身带 `sha` 时才记录，默认回填不读文件内容（预留字段）。
- **回填断点续跑有崩溃窗口**：若上次恰好停在 `tool/call` 与 `tool/result` 之间，该条结果可能漏记，下次全量重建或新轮次可修正。
- **卸载不清理投影缓存**：DSH 自身可能在 `$DSH_HOME` 下写入本插件的投影检查点，内容同样是「只存引用」；插件不清理它，DSH 重建缓存后自然失效。
- **「全部会话」依赖宿主路由**：索引经同源路由 `/artifacts-panel/...` 提供给浏览器，由 DSH WebServer 的 `auth: 'required'` 做来源与凭据校验；宿主没有该路由时可在设置页手填索引目录降级，否则显示「索引服务不可用」。重建索引使用受同一认证保护的 `POST /artifacts-panel/rebuild`。

## 兼容性

- `engines.dsh`：`>=0.2.2-rc.2 <0.3.0 || >=0.3.0-rc.4 <0.5.0-0`。保留上游 0.2.x 范围，同时允许 DSH `0.3.0-rc.4` 与 `0.4.0-rc.1` 安装；这是 fork 增加的兼容声明，不代表上游对 rc4 的测试或背书。
- 与 rc4 的兼容改动集中在 Host 的 `index.js`：原生 WebServer 路由认证、索引默认无上限、持久索引目录与归属保护。浏览器侧 `client.js` 在本 fork 中演进到 `local.5` 的仅产物扁平列表：`local.4` 的紧凑控件、交付物默认视图、自动打开与主会话分组优先保留，`local.5` 去掉主界面里的统计、回复、路径、标签和时间线/分组标题，并把筛选/排序/搜索收进「⋯」。`local.6` 修复 rc4 下缺失的 `remote.desktopFiles` 注入，恢复右键「在文件夹中显示」「用默认应用打开」，旧的 `remote.session` 路径接口只作为回退。`local.7` 只把紧凑布局下「更多」弹层的 `z-index` 从 9 提到 36，使其高于 `z-index:33` 的透明遮罩。`local.8` 适配 DSH `0.4.0-rc.1`：`workspaceFiles.read/readBytes` 改传 `{ path }` 位置对象（索引读取传绝对路径，另存/下载传解析后的绝对路径），仅当宿主以 `gateway/input-invalid` 明确拒绝位置对象时才回退旧的字符串形状。`inject` 仍用 `.` 键：0.4 的 cordis 4.3 会静默规范化旧写法，而 0.3 依赖的 cordis 4.2.1 不识别 `:` 键，迁到 `:` 会让旧宿主加载不到插件。Host 会话日志格式与索引 v1 格式均未改。`local.9` 修复紧凑侧栏「更多」弹层底部被截断、无法滚动：`.ap-page.ap-page-simple .ap-moremenu-panel` 的 `max-height` 改为 `min(38em, calc(100dvh - 6.5em))`，`overflow-x:hidden;overflow-y:auto`、`overscroll-behavior:contain;scrollbar-width:thin`，并保留 `z-index:36`；弹层打开时用 JS 按 `window.innerHeight` 与最近裁剪祖先底部的较小值内联钳制 `maxHeight`，窗口 `resize` 时重算。`local.10` 修复 `local.9` 之后仍「滑动不了」的问题：视口滚动监听在捕获阶段触发，弹层自身滚动也会命中并立即 `setMoreOpen(false)`；现在 `onViewportChange(event)` 先用 `isScrollInsidePanel(event.target, morePanelRef.current)` 判断来源，来自弹层内部的滚动直接忽略，弹层外滚动与 `resize` 仍关闭弹层和卡片菜单。`local.11` 只改浏览器侧 `DOC_EXT`：加入 `docx`，`fileKind()` 因此把 `.docx` 判为 `doc`（`DELIVERABLE_EXT` 原本就含 `docx`，无需改动）；`__testing` 导出 `fileKind` 供回归测试。Host 侧 `index.js` 的 `DOC_EXTENSIONS` 在 `local.11` 时未动，已有索引分片里已写入的 docx 行仍是 `kind:"file"`；`local.12` 把 `docx` 加入 Host 侧 `DOC_EXTENSIONS`，升级重启 DSH 后需在面板设置页「重建索引 → 立即重建」（`POST /artifacts-panel/rebuild`）一次，历史 docx 才会以 `kind:"doc"` 重写进分片。`local.13` 把同一思路扩展到 `pdf`、`doc`、`rtf`、`odt`、`wps`：Host 与浏览器两侧同步加入 `DOC_EXTENSIONS`/`DOC_EXT`，`xls`/`xlsx`/`ppt`/`pptx`/`ods`/`odp` 有意保持 `file`；历史分片里的 PDF/旧版文档行同样需要升级重启后重建一次索引才会以 `kind:"doc"` 重写。注意索引只收录 `deliverables/presented` 与 `write`/`edit` 类工具的产物：由脚本生成、会话里从未调用 `present` 的文件不会进索引，重建也不会出现。跨版本范围后续仍需随 DSH API 变化回归验证。
- 运行时依赖 `@deepseek-ai/schemastery`（`^3.19.0`），由安装流程解析；本仓带预构建的浏览器产物，不需要构建步骤。本 fork 未修改依赖声明，也未提交 `node_modules/`。
- 本地回归：在插件目录执行 `npm test`（即 `node --test test/index.test.mjs test/client.test.mjs`，无需新增依赖）。`index.test.mjs` 覆盖持久化、路由、容量与 Office/压缩包/可执行文件收录；`client.test.mjs` 覆盖紧凑默认设置、旧设置迁移、交付物判定、回复隐藏、主会话运行分组、`local.5` 的产物压平/去重/精简界面结构、`local.6` 的 rc4 `desktopFiles` 优先与回退、失败传播、菜单显隐与命名空间注入、`local.7` 的弹层层级回归，以及 `local.8` 的 `workspaceLocation` 形状、旧形状回退与 `.` 键注入、`local.9` 的弹层滚动/高度钳制回归，以及 `local.10` 的弹层内滚动来源判定与守卫顺序回归，`local.11` 的 `docx` 归类/过滤/折叠回归，`local.12` 的 Host 侧 docx 折叠为 `doc` 与分片校验回归，以及 `local.13` 的 `pdf`/旧版办公文档归类、过滤、折叠与分片校验回归。

## 卸载

- **图形界面**：Plugins → 找到「产物面板」→ Remove。
- **命令行**：

  ```bash
  dsh plugin --profile <profile> remove dsh-artifacts-panel
  ```

卸载后重启 DSH。按实际生效位置清理索引：默认在 `$DSH_HOME/artifacts-panel/index/`；没有有效 `DSH_HOME` 时在 `~/.dsh/artifacts-panel/index/`；宿主配置了绝对 `indexDir` 时就是该目录。确认后手动删除该目录即可重置（插件目录下的旧 `.index/` 只做一次性复制迁移，可自行清理）。插件只为自己的目录写入归属标记 `.artifacts-panel-index`，不会清理其他目录。

## License 与致谢

MIT License，见 [LICENSE](LICENSE)；fork 来源、基线与修改声明见 [NOTICE](NOTICE)；版本变更见 [CHANGELOG.md](CHANGELOG.md)。

基于 DeepSeek Harness 公开的 Cordis 插件 API 构建；运行时依赖 `@deepseek-ai/schemastery`。上游项目由 Mingwei Ma 维护，地址为 [mingweima/dsh-artifacts-panel](https://github.com/mingweima/dsh-artifacts-panel)。本 fork 的问题与建议请提 [fork GitHub Issues](https://github.com/xiaoyi-suncold/dsh-artifacts-panel/issues)。
