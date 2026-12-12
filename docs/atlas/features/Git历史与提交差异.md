# Git 历史与提交差异

- 最后校验：2026-12-13（@ main）
- 状态：已上线
- 关联决策：[Git 历史过滤式搜索在列表内点击时不收起](../../lore/decisions/2026-12-13-Git历史过滤式搜索在列表内点击时不收起.md)
- 关联坑点：[提交详情弹窗头部不封顶挤掉文件列表](../../lore/pitfalls/2026-12-13-提交详情弹窗头部不封顶挤掉文件列表.md), [过滤搜索持有已切走的搜索目标](../../lore/pitfalls/2026-12-13-过滤搜索持有已切走的搜索目标.md)
- 关联功能：[标签内搜索](标签内搜索.md)、[源代码管理](源代码管理.md)

## 1. 业务需求

在不离开终端工作区的情况下查看仓库历史：

- 以提交图加列表的形式浏览提交，滚动到底自动加载更早的提交；
- 用 Ctrl/Cmd+F 过滤提交（按标题、作者、邮箱、短 SHA），点击某个被过滤出来的提交能正常打开它的详情；
- 点击提交打开详情弹窗：复制完整 SHA、跳转到托管平台的提交页、查看该提交的文件列表，再点文件打开该文件的提交差异；
- 查看工作区改动或提交文件差异时，除了颜色，还要在行号左侧用 `+` / `-` 符号标出新增、改动和整块删除的行。

## 2. 入口与调用链

- 打开历史标签：
  - 源代码管理面板头部的图按钮 → `src/modules/source-control/useSourceControlContext.ts:110` 的 `openGitGraphFromContext`（优先使用正在刷新的仓库快照，否则按当前上下文重新解析仓库）；
  - 标签栏新建菜单 → `src/app/App.tsx:1738` 的 `onNewGitGraph`；
  - 资源管理器文件/目录右键与搜索结果的「打开 Git 历史」→ `src/modules/source-control/useRepositoryTargeting.ts:96` 的 `openGitHistory`；
  - 以上最终调用 `useTabs` 的 `openCommitHistoryTab`（`src/modules/tabs/lib/useTabs.ts:1046`），经 `planCommitHistoryOpen`（`:493`）按「空间 + repoRoot」复用已有标签，标题为 `History · <branch>`。
- 渲染：`src/app/components/WorkspaceSurface.tsx:169` 常驻挂载 `GitHistoryStack`（懒加载，`src/modules/git-history/GitHistoryStackLazy.tsx`），`GitHistoryStack` 取出活动 `git-history` 标签后渲染 `GitHistoryPane`（`src/modules/git-history/GitHistoryPane.tsx:200`）。
- 列表数据：首次 `native.gitLog(repoRoot, { limit: 30 })`（`native.ts:351`，Rust `git_log` → `operations.rs:584` 的 `log`）；滚动距底小于 240px 且未在过滤状态时带 `beforeSha` 加载下一页，按 SHA 去重合并。
- 提交图：`layoutGraph`（`src/modules/git-history/lib/graph.ts:80`）把「从新到旧」的提交映射为 lane 行；追加分页时传入上一页的尾状态，lane 编号不会回溯变化。左右轨道由 `GraphRail`（`src/modules/git-history/GraphRail.tsx:99`）绘制，可见 lane 上限 6，超出的行尾显示 `+N`。
- 过滤：`GitHistoryPane` 通过 `onSearchHandle` 向 App 暴露 `setQuery` / `clearQuery` / `matchCount`（`:219`），由 `SearchInline` 的 `git-history` 目标驱动；输入至少 2 个字符才生效，用 `buildSearchRegExp` 对 subject、author、authorEmail、shortSha 依次匹配，正则非法时按无匹配处理。
- 点击行：`handleRowClick`（`:468`）以点击位置为锚点打开 `Popover`，并调用 `fetchFiles`（`:440`）取文件列表（内存缓存上限 16 条，同一 SHA 请求去重）；行内的 SHA 单元带 `data-copy-sha`，行按钮识别到该标记时只复制完整 SHA 并短暂显示对勾（`:743`），不打开详情。
- 详情弹窗：`CommitDetail`（`:878`）头部可复制 SHA；远程地址能解析为 GitHub、GitLab、Bitbucket 时显示对应平台的提交链接按钮；文件行点击后调用 `openCommitFileDiffTab`（`useTabs.ts:1065`），按「repoRoot + sha + path」复用 `git-commit-file` 标签。
- 差异查看：`git-commit-file` 与 `git-diff` 标签都由 `GitDiffStack` 渲染 `GitDiffPane`（`src/modules/editor/GitDiffPane.tsx:170`）；数据分别来自 `fetchCommitDiff` / `fetchWorkingDiff`（`src/modules/editor/lib/diffCache.ts`）。
- 差异符号：`GitDiffPane` 在 `unifiedMergeView` 之后追加 `diffSignGutter()`（`GitDiffPane.tsx:259`），由 `src/modules/editor/lib/diffSigns.ts` 的独立 gutter 提供左侧符号列。

## 3. 涉及文件

| 文件 | 角色 | 备注 |
|---|---|---|
| `src/modules/git-history/GitHistoryPane.tsx` | 历史列表与详情弹窗 | 分页、过滤、行点击、SHA 复制、文件列表、弹窗高度约束 |
| `src/modules/git-history/GitHistoryStack.tsx` | 标签分派 | 取出活动历史标签并渲染面板 |
| `src/modules/git-history/GitHistoryStackLazy.tsx` | 懒加载包装 | 分包未就绪时渲染空占位 |
| `src/modules/git-history/GraphRail.tsx` | 提交图轨道 | SVG 绘制节点、直连与分支曲线，可见 lane 上限 6 |
| `src/modules/git-history/lib/graph.ts` | 图布局纯函数 | `layoutGraph` 维护 lane 预期并支持增量追加 |
| `src/modules/git-history/lib/remoteWebUrl.ts` | 远程地址解析 | SSH/HTTPS 远程转 GitHub、GitLab、Bitbucket 提交页 |
| `src/modules/editor/GitDiffPane.tsx` | 差异视图 | `unifiedMergeView` + 差异符号 gutter + 二进制/大文件回退 |
| `src/modules/editor/lib/diffSigns.ts` | 差异符号纯函数与 gutter | `addedLineStarts`、`deletedLineCount`、`diffSignGutter` |
| `src/modules/tabs/lib/useTabs.ts` | 标签计划 | `planCommitHistoryOpen`、`openCommitFileDiffTab` |
| `src-tauri/src/modules/git/commands.rs` | Tauri 命令 | `git_log`、`git_commit_files`、`git_commit_file_diff`、`git_remote_url` |
| `src-tauri/src/modules/git/operations.rs` | git 操作 | `log`、`commit_files`、`commit_file_diff`、`remote_url` |

## 4. 数据流 / 关键流程

1. 打开历史标签后，`GitHistoryPane` 清空文件缓存并拉取第一页；滚动接近底部时追加下一页，`endReached` 后不再请求。
2. 每次提交列表变化，图布局按「首提交未变则增量、否则整体重算」复用缓存结果（`GitHistoryPane.tsx:262`）。
3. 过滤查询由 `SearchInline` 写入；过滤期间暂停自动加载更多，只过滤已加载的提交，命中数通过 `matchCount` 回传给弹窗。
4. 点击行打开详情弹窗并异步取文件列表；SHA 单元点击只复制完整 SHA。详情弹窗根节点最大高度 60vh，头部最多 30vh 且可独立滚动，文件区最小高度 7rem 并独立滚动。
5. 文件行点击创建或复用 `git-commit-file` 标签；`GitDiffPane` 从缓存读取差异，未命中时请求 `git_commit_file_diff` 或工作区差异接口。
6. 差异渲染用 `unifiedMergeView` 展示改动；`diffSignGutter` 读取 merge 包的 `getChunks`：B 侧被新增或改动的行建立 `+` 标记，整块删除的 chunk 作为 widget 渲染逐行 `-`。二进制或超过 256KB 的文件回退为 patch 文本，不显示符号。

## 5. 对外接口

- `native.gitLog / gitCommitFiles / gitCommitFileDiff / gitRemoteUrl`（`src/modules/ai/lib/native.ts:351` 起），契约由 `src-tauri/src/modules/git/commands.rs:198` 起定义。
- 标签类型 `GitHistoryTab`、`GitCommitFileDiffTab`（`src/modules/tabs/lib/useTabs.ts:107`、`:116`）。
- `GitHistorySearchHandle`：`setQuery(query, options?)`、`clearQuery()`、`matchCount()`。
- 无 HTTP 接口；远程平台链接只做字符串拼接后交给系统浏览器。

## 6. 配置与依赖

- 依赖 `@codemirror/merge` 的 `unifiedMergeView`、`getChunks`、`getOriginalDoc`，`@tanstack/react-virtual` 做列表虚拟化。
- 依赖系统 `git`；命令与进程封装见 [源代码管理](源代码管理.md)。
- 无新增偏好键或持久化格式。

## 7. 已知限制与注意事项

- 过滤只作用于已加载的提交，不会为搜索扩大分页范围；少于 2 个字符不生效，正则非法时列表为空。
- 过滤式搜索的弹窗在点击 `[data-git-history-pane]` 内部（列表与详情弹窗）时保持打开；切换搜索目标类型时只重置弹窗，不向新目标发送 `clearQuery`，也不抢焦点。原因见[关联决策](../../lore/decisions/2026-12-13-Git历史过滤式搜索在列表内点击时不收起.md)与[关联坑点](../../lore/pitfalls/2026-12-13-过滤搜索持有已切走的搜索目标.md)。
- 提交图最多绘制 6 条 lane，更多分支只在行尾标 `+N`，不提供横向滚动。
- 复制 SHA 使用 `navigator.clipboard`，失败时静默忽略，界面仍显示已复制反馈。
- 详情弹窗的头部高度上限与文件区最小高度是固定约束：去掉任一约束，长提交信息会把文件列表挤成 0 高度，见[关联坑点](../../lore/pitfalls/2026-12-13-提交详情弹窗头部不封顶挤掉文件列表.md)。
- 差异符号只描述 B 侧（当前文档）与整块删除；二进制文件和大文件回退为 patch 文本，没有符号列。
- 新增过滤字段时同时修改 `buildSearchRegExp` 的匹配对象与 `matchCount` 的口径，否则弹窗计数与列表不一致。

## 8. 变更记录（功能级）

- 2026-12-13：新增本功能文档。补登记提交图、分页历史列表、Ctrl+F 过滤、提交详情弹窗、提交文件差异与工作区差异；点击 SHA 复制、列表内点击保持搜索弹窗、详情头部高度约束、差异符号 gutter（`src/modules/editor/lib/diffSigns.ts`）均于本版本登记。
