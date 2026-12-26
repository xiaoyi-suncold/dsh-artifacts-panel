# 产物面板 UI 与 rc4 兼容记录

本目录记录浏览器侧 `client.js` 的界面调整和公开演示截图。Host `index.js` 的索引格式、路由与持久化规则见根目录 [CHANGELOG.md](../../CHANGELOG.md)。

## 0.2.1-local.7：修复紧凑侧栏「更多」筛选弹层的点击遮挡

- `local.6` 的紧凑布局给 `.ap-moremenu-panel` 设了 `z-index:9`，低于透明遮罩 `.ap-menu-backdrop-card` 的 `z-index:33`。点击「全部会话」「文档」「图片」「文件」「排序」「显示全部轮次」时实际命中遮罩，弹层被关掉，选项看起来点不了。
- 现将紧凑弹层改为 `z-index:36`，高于遮罩；其余布局、尺寸、筛选与排序逻辑不变。
- 回归：`node --check client.js` 通过，`node --test test/index.test.mjs test/client.test.mjs` 为 **26 pass / 0 fail**。在 DSH Desktop `0.3.0-rc.4` 重载渲染进程后实机逐项点击：全部会话、本会话、文档、图片、文件、全部、交付物、最新在前、按名称、默认、显示全部轮次均可点击，弹层保持打开且选中状态即时更新。

## 0.2.1-local.6：恢复 rc4 原生右键文件动作

- DSH `0.3.0-rc.4` 已移除旧的 `remote.session.canOpenWorkspacePath / openWorkspacePath`，所以早期版本会把依赖这两个接口的「在文件夹中显示」「用默认应用打开」一起隐藏。
- 现在优先使用官方 `remote.desktopFiles.canOpen()` 与 `remote.desktopFiles.open()`：
  - 在文件夹中显示：`open({ path, action: 'reveal' })`
  - 用默认应用打开：`open({ path })`
  - 旧 remote 接口仅作为兼容回退；客户端 `inject` 显式声明 `remote.desktopFiles`。
- 失败时会显示明确的文件操作错误提示。英文标签由旧的 “Reveal in Finder” 修正为 “Show in folder”。
- 回归：`node --check client.js` 通过，`node --test test/index.test.mjs test/client.test.mjs` 为 **25 pass / 0 fail**。

### 公开截图

| 截图 | 内容 |
| --- | --- |
| [local5-sidebar.png](local5-sidebar.png) | 仅产物列表：标题、刷新、更多和一列文件 |
| [local5-options.png](local5-options.png) | 搜索、范围、维度、内容类型、排序与导出收进「更多」弹层 |
| [local6-context-menu.png](local6-context-menu.png) | rc4 实机右键菜单已出现「在文件夹中显示」「用默认应用打开」 |
| [local6-native-reveal.png](local6-native-reveal.png) | 直接调用 DSH 官方 `revealNativePath` 进行 Windows 原生定位验证，资源管理器打开插件目录并选中 `README.md` |

以上截图只保留插件界面、弹层或资源管理器；包含私人会话正文的完整窗口验收截图不随公开仓库发布。

## 0.2.1-local.5：只显示产物

- 右侧栏主视图只保留标题「产物」、刷新与更多两个图标，以及无边框的文件清单。
- 每行只显示类型图标和文件名；点击打开，悬停/聚焦显示收藏与更多操作。最终回复、统计行、轮次/任务标题、路径、描述、来源标签和新手引导不再出现在主视图。
- `flattenArtifactRows` / `flattenArtifactGroups` 按文件路径去重，同一文件跨轮次或分组只保留最新一条。
- 搜索与全部筛选、导出、设置及侧栏切换收进「更多」弹层。
- 保留主题语义色、三档密度、字号缩放、键盘焦点和 `prefers-reduced-motion`。

## 0.2.1-local.4：紧凑侧栏与默认交付物视图

- 修正 `--ap-fs-*` 字号映射并缩小控件、回复正文与元数据；窄侧栏下顶栏、筛选弹层和更多菜单均保持在面板内。
- 默认 `filter="deliverables"`、`showReplies=false`、`defaultDimension="turns"`、`autoOpenSidebar=true`，设置版本升至 3；迁移旧设置时保留主题、密度和内容开关。
- 主会话产物在运行/任务分组中优先；无产物的文字轮次不再占位。
- 相关细节与后续变更见根目录 [README.md](../../README.md) 和 [CHANGELOG.md](../../CHANGELOG.md)。
