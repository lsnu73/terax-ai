# 不可违反的硬约束

每条约束带唯一编号、违反代价与代码强制点。新约束追加在末尾，编号不复用。

- **INV-001** macOS 上禁止给设置窗口同时设置 parent 与 always_on_top。
  - 违反代价：破坏 WebView 合成，设置窗口可能藏到主窗口后面（上游 issue #33、#957）。
  - 强制点：`src-tauri/src/lib.rs` 的 `open_settings_window`——当前实现完全不使用 always_on_top，从结构上杜绝该组合。

- **INV-002** 设置窗口不得以 always_on_top 浮动于其他应用之上；其层级必须与主窗口一致（主窗口的子窗口、普通层级）。
  - 违反代价：用户切换到其他软件后设置窗口仍钉在屏幕上（2026-10-23 报告的 bug）。
  - 强制点：`src-tauri/src/lib.rs` 的 `open_settings_window`（builder 不再设置 `always_on_top`，已有窗口分支不再调用 `set_always_on_top`）。
  - ⚠️ 此条暂无自动化测试强制（原 `settings_float_only_outside_macos` 测试随修复一并删除），靠代码评审把关。

- **INV-003** 模型配置的唯一事实来源是应用数据目录下的 `terax-ai-models.json`；运行时不得硬编码厂商参数名、思考取值或模型清单。
  - 违反代价：新增/调整国内厂商又要改代码并重新发版；厂商改名参数时全量请求静默失败。
  - 强制点：`src/modules/ai/config/defaults.ts` 只提供种子数据；所有请求参数经 `resolveRequestParams`（`config/params.ts`）从配置生成；`agent.ts` 仅按封闭的 `protocol` 枚举分支。

- **INV-004** API Key 只允许存操作系统钥匙串；`terax-ai-models.json` 里只能出现 `keyringAccount` 账户名。
  - 违反代价：明文密钥进入可备份/可同步的配置文件，造成泄露。
  - 强制点：`normalizeProvider()` 会移除 `headers` 中的 `Authorization` / `x-api-key` / `api-key` / `x-goog-api-key` 并产生 warning；密钥读写只经 `keyring.ts`。

- **INV-005** 合并请求参数时必须保留传输层保护键，思考档位的映射结果 `null` 表示省略该键。
  - 违反代价：用户 `extra` 覆盖 `model` / `messages` / `stream` / `tools` 会直接破坏请求；把 `null` 当成真实值发送会让「关闭思考」被厂商拒绝。
  - 强制点：`config/params.ts` 的 `PROTECTED_BODY_KEYS` / `PROTECTED_HEADERS`；`resolveRequestParams` 把映射为 `null` 的参数丢弃；`config.test.ts` 有对应断言。

- **INV-006** UI 编辑与手工编辑 JSON 必须走同一条 `normalizeAiConfig` 校验链路；手工改文件后由用户显式触发 Reload，不做文件监听。
  - 违反代价：两条写入路径产生不同结构，或监听与未保存草稿互相覆盖。
  - 强制点：`useAiConfigStore.replace()` 与 `persist.readAiConfig()` 都调用 `normalizeAiConfig`；`ModelsSection` 的 “Reload from disk” 是唯一手工重载入口。

- **INV-007** 钥匙串账户列表只能来自已 hydrate 的配置快照；Provider 增删或配置重载后必须重新读取密钥。
  - 违反代价：已保存的 API Key 全部表现为“未配置”，AI 输入框不可用（见 pitfalls/2026-10-28-keys-before-config-hydration.md）。
  - 强制点：`src/modules/ai/hooks/useAiBootstrap.ts` 的密钥 effect 以 `configHydrated` 门控并依赖 `config`；`src/settings/sections/ModelsSection.tsx` 的 `getAllKeys()` effect 依赖 `config`。
  - ⚠️ 此条暂无自动化测试强制，靠启动时序评审与手工回归把关。

- **INV-008** 设置页每个面向用户的配置项必须提供 info 悬浮说明，写清「改变它的后果」和「该填什么」；不能靠字段名让用户猜语义。
  - 违反代价：用户面对 `Thinking (JSON) = null` 这类正常但无解释的取值时无从下手（2026-10-28 实际反馈）。
  - 强制点：`src/settings/sections/models/StructuredFields.tsx` 的 `InfoHint` 组件；`ModelsSection.tsx` 的 `FieldRow` 接受 `info` 参数。
  - ⚠️ 此条暂无代码强制，属口头约定，靠新增设置项时的评审把关。

- **INV-009** `src/modules/i18n/` 是底层模块，禁止静态 import 任何上层模块（尤其是 `settings/preferences`、`settings/store` 方向）；组件外取文案用运行期 `t()`，不允许为了取值给 i18n 加静态依赖。
  - 违反代价：闭合 `settings/store → … → i18n → preferences → store` 这类循环，入口顶层 await 模块 TDZ 崩溃，窗口永不显示且无任何报错输出（见 pitfalls/2026-10-28-i18n-circular-import-tdz.md）。
  - 强制点：`i18n/index.ts` 对 preferences 的引用是 `initI18n()` 内的动态 `await import`；反向（上层模块 import i18n 用 `t()`）合法且鼓励。
  - ⚠️ 此条暂无自动化强制，靠代码评审把关。

- **INV-010** 任何新增的用户可见文案必须进 `src/modules/i18n/locales/` 字典且 en/zh 同步，禁止在组件里直接写英文字面量；发给 LLM 的 prompt、持久化数据默认值、专有名词除外（完整边界见 decisions/2026-10-28-i18n-architecture.md）。
  - 违反代价：界面中英混杂；只加 en 不加 zh 时中文用户看到英文兜底。
  - 强制点：zh 字典以 `: typeof en` 声明，en/zh 键不同构会让 `tsc` 编译失败——「漏译」在编译期必然暴露；「组件里新写死英文」暂无代码强制，靠评审把关。

- **INV-011** 设置页表单中，一个区块的空态提示与其主操作按钮必须放进同一个容器（虚线框），且相邻区块之间的间距必须明显大于区块内部元素的间距；按钮不得游离在两个区块之间、与上下等距。
  - 违反代价：按钮与相邻区块标题等距时，用户无法判断按钮属于上方还是下方区块（2026-10-29 实际反馈：Params 的「添加参数」被误认为可能属于 Thinking）。
  - 强制点：`src/settings/sections/models/StructuredFields.tsx` 的 `ParamsForm` / `KeyValueEditor` 空态把提示与按钮收进同一虚线框；`ModelsSection.tsx` 两个编辑器把结构化字段包进独立的 `gap-4` 容器。
  - ⚠️ 此条暂无代码强制，属口头约定，靠评审把关；固定宽度输入框（如 `w-40`）里的占位提示同理必须能在该宽度内完整显示，长示例放 InfoHint 而非 placeholder。

- **INV-012** 面向用户展示的快捷键必须从 `ShortcutId` 注册表和用户偏好动态生成，禁止在按钮提示、菜单或 placeholder 中硬编码键名。
  - 违反代价：用户改键后提示仍显示旧键位，界面给出错误操作指令。
  - 强制点：`src/modules/shortcuts/components/ShortcutTooltip.tsx` 的 `ShortcutTooltip` / `ShortcutHint`，以及 `src/modules/shortcuts/lib/useShortcutTokens.ts` 的 `useShortcutHint` / `shortcutHintLabel`；所有文案统一从 `src/modules/shortcuts/shortcuts.ts` 的 `SHORTCUTS` 与 preferences 的 `shortcuts` 取值。
  - 注意：此条暂无 Lint 自动强制，新增带快捷键的按钮必须使用上述公共 API，靠代码评审把关。
  - 代码索引：见 [atlas/features/快捷键提示.md](../atlas/features/快捷键提示.md)。

- **INV-013** 终端右键存在非空文本选区时，选区「问问 Terax」流程必须优先；只有无选区且命中 OSC 133 块范围时才能打开块操作菜单，两种菜单不得同时出现。
  - 违反代价：块菜单覆盖用户选区语义，或两个浮层同时出现，导致「问问 Terax」和块操作都不可靠。
  - 强制点：`src/modules/terminal/TerminalPane.tsx` 的 `onContextMenuCapture` 先读取 `session.getSelection()`，有选区时阻止 Radix 块 ContextMenu；无选区时才经 `GhosttyBlocks.blockAtLine` 命中块。
  - 注意：此条暂无自动化测试强制，靠交互代码评审把关。
  - 代码索引：见 [atlas/features/终端命令与结果块.md](../atlas/features/终端命令与结果块.md)。

- **INV-014** Ctrl+R 永久保留给终端历史命令搜索，任何全局快捷键默认绑定、用户旧偏好或新录制绑定都不得抢占它。
  - 违反代价：window 捕获阶段的全局处理器先截获按键，终端 Shell 无法收到 Ctrl+R，PSReadLine 或 readline 的反向历史搜索失效；设置页还会保存一个实际失效的快捷键。
  - 强制点：`src/modules/shortcuts/lib/useGlobalShortcuts.ts` 在匹配前排除 `isTerminalHistoryBinding`；`src/settings/sections/ShortcutsSection.tsx` 拒绝保存并显示冲突警告；按键到达 Shell 后由 PSReadLine 或 readline 自行处理。
  - 注意：此条暂无自动化测试强制，靠跨模块代码评审把关。
  - 代码索引：见 [atlas/features/终端命令与结果块.md](../atlas/features/终端命令与结果块.md)。

- **INV-015** 需要在设置页全局搜索中命中的选项，必须同时在 `SETTING_SEARCH_ITEMS` 登记并在目标分区提供相同的稳定 `data-setting-id`；禁止使用显示文本或 DOM 序号定位。
  - 违反代价：选项无法被搜索到，或选择结果后只能回到分区顶部；按文本/序号定位会在语言切换和条件渲染后跳到错误位置。
  - 强制点：`src/settings/components/SettingsSearch.tsx` 只过滤索引；`src/settings/SettingsView.tsx` 只按目标 ID 查询锚点；普通行通过 `src/settings/components/SettingRow.tsx` 的 `searchId` 输出锚点。
  - ⚠️ 索引与锚点的一致性暂无代码强制，属口头约定，靠新增设置项时的评审把关。
  - 代码索引：见 [atlas/features/设置页.md](../atlas/features/设置页.md)。

- **INV-016** 终端全文查找与命令块局部查找必须复用 `SearchInline` 的同一套搜索弹窗，只允许替换 `TerminalSearchController` 和搜索范围；禁止在块覆盖层或菜单中另建搜索输入框。
  - 违反代价：入口的焦点生命周期、键盘导航和正则能力再次分叉；右键菜单的终端焦点恢复会覆盖独立输入框焦点，使用户输入直接进入 Shell。
  - 强制点：`src/app/App.tsx` 的 `searchTarget` 统一选择全文或局部控制器；`src/modules/terminal/ghostty/search/GhosttyBlockSearchController.ts` 适配既有终端搜索契约；`src/modules/terminal/block/BlockOverlay.tsx` 不再包含 SearchBar。
  - ⚠️ 此条暂无自动化测试强制，靠交互代码评审把关。
  - 代码索引：见 [atlas/features/终端命令与结果块.md](../atlas/features/终端命令与结果块.md)；焦点坑见 [pitfalls/2026-11-02-命令块查找焦点被终端抢回.md](pitfalls/2026-11-02-命令块查找焦点被终端抢回.md)。

- **INV-017** `tauri-plugin-single-instance` 必须是 `src-tauri/src/lib.rs` builder 链上第一个注册的插件，新增插件不得插到它前面。
  - 违反代价：二次启动的进程会先执行排在前面的插件 setup，再在单实例检查处退出。当前这些 setup 无副作用，但未来任何在 setup 里创建窗口、写文件或占用独占资源的插件都会在注定退出的进程里跑一遍，产生竞态或残留；官方插件文档同样要求第一个注册。
  - 强制点：`src-tauri/src/lib.rs:151` 的注册顺序（`modules::single_instance::plugin` 排在 clipboard 插件之前，代码内已留注释说明）。
  - ⚠️ 此条暂无自动化强制（注册顺序无法静态断言），靠评审把关。
  - 代码索引：见 [atlas/features/关闭窗口与系统托盘.md](../atlas/features/关闭窗口与系统托盘.md)。

- **INV-018** 无边框透明窗口最大化时，页面根容器必须铺满不透明像素（四角直角），不得保留任何透明真空区；新增自绘透明覆盖层必须同步纳入最大化直角规则。
  - 违反代价：最大化后窗口四角残留透明像素，WebView 对全透明像素放行命中测试，点击穿透到下层窗口（见 pitfalls/2026-11-08-最大化后四角点击穿透.md）。
  - 强制点：`src/lib/maximizedChrome.ts` 把最大化状态镜像到 `<html data-maximized>`；`src/styles/globals.css` 的 `html[data-chrome="borderless"][data-maximized]` 规则清零 `#root`/`#settings-root`/`#ai-root` 与 `.terax-bg-surface` 的圆角和描边。
  - ⚠️ CSS 规则与属性镜像分属两处，暂无自动化测试强制二者同步，靠评审把关。
  - 代码索引：见 [atlas/features/无边框窗口与边框交互.md](../atlas/features/无边框窗口与边框交互.md)。

- **INV-019** 窗口左右边缘的 webview 侧交互必须与 tao 的原生 resize 命中互补：非最大化时最外圈（SM_CXFRAME，约 4px）由 tao 在 `WM_NCHITTEST` 中返回 resize 命中，网页收不到该区域的指针事件，任何边缘控件不得假设能覆盖最外圈像素；最大化时 tao 不再返回 resize 命中，整条边框的事件全部进入网页。
  - 违反代价：边缘控件在非最大化时于最外圈永远收不到事件、在最大化时却表现正常，行为随窗口状态分裂；或整条边框被侧栏操作占用，用户无法调整窗口宽度。
  - 强制点：`src/app/components/WindowEdgeValves.tsx` 的 `maximized`/`resizeActive` 分流（非阀区域调 `startResizeDragging`）；`src-tauri/capabilities/default.json` 的 `core:window:allow-start-resize-dragging` 权限。
  - ⚠️ 此条暂无自动化强制（依赖 tao 平台实现行为），靠评审把关。
  - 代码索引：见 [atlas/features/无边框窗口与边框交互.md](../atlas/features/无边框窗口与边框交互.md)；决策依据见 [decisions/2026-11-08-无边框窗口边缘交互分流.md](decisions/2026-11-08-无边框窗口边缘交互分流.md)。

- **INV-020** `react-resizable-panels` 的 `minSize` 是布局硬钳制：低于最小宽度的 `resize()` 会被钳回 `minSize`（收起态则按 `collapsedThreshold` 钳回 `collapsedSize`），任何需要面板展示亚最小宽度的交互（如收起态拖阀渐进展开）必须在手势期间临时把面板 `minSize` 降为 0，并在手势收尾时恢复钳制、把宽度补齐到最小宽度；`beginDragOpen()` 与 `endDragOpen()` 必须严格配对，不得只调其一。
  - 违反代价：收起态拖阀全程无视觉反馈（拖动距离不足阈值时面板纹丝不动、过阈值后从 0 跳到最小宽度）；或钳制解除后未恢复，内置分隔线此后可把面板拖到低于最小宽度并落盘。
  - 强制点：`src/app/components/WindowEdgeValves.tsx` 的 `EdgeValveController` 契约（`beginDragOpen`/`applyDragOpen`/`endDragOpen`，pointerdown 调 begin、pointerup/pointercancel 必调 end）；`src/app/App.tsx` 的 `sidebarLiveMinSize`/`aiPanelLiveMinSize` 状态与两个 `ResizablePanel` 的 `minSize` 属性。
  - ⚠️ begin/end 配对靠阀组件的单一路径保证（pointerup 与 pointercancel 共用 `onUp`），暂无自动化测试强制。
  - 代码索引：见 [atlas/features/无边框窗口与边框交互.md](../atlas/features/无边框窗口与边框交互.md)；坑点分析见 [pitfalls/2026-11-08-收起态拖阀展开被面板库最小宽度钳制吞掉.md](pitfalls/2026-11-08-收起态拖阀展开被面板库最小宽度钳制吞掉.md)。

- **INV-021** AI 命令的 `{ shell, command_dialect }` 元数据与真实进程 argv 必须来自 Rust 的同一个 `OneShotShell` 解析结果；前端不得根据平台、PATH 或工作区另写一份 Shell 推断。
  - 违反代价：模型收到的方言提示与实际解释器分叉，例如提示 PowerShell 而实际回退到 cmd，导致首轮命令继续失败且错误方向更难排查。
  - 强制点：`src-tauri/src/modules/shell/mod.rs` 的 `resolve_oneshot_shell` 同时供 `shell_describe` 和 `build_oneshot_command` 使用；Windows/WSL/Unix 单元测试断言描述与 argv 一致，方言序列化测试锁定前端字符串契约。
  - 代码索引：见 [atlas/features/AI命令执行.md](../atlas/features/AI命令执行.md)；决策依据见 [decisions/2026-11-12-AI命令方言在执行前注入.md](decisions/2026-11-12-AI命令方言在执行前注入.md)。

- **INV-022** 终端光标的绘制与闪烁必须同时受原生窗口焦点、标签内逻辑活动窗格和终端 textarea 真实 DOM 焦点门控；不得用 textarea blur 改写逻辑 `focused`，也不得用焦点状态改写 Ghostty 原生光标设置。
  - 违反代价：AI Composer 或搜索框已经持有键盘焦点时终端仍显示光标；或块编辑器等应用内焦点变化错误降低 pane pacing、丢失活动窗格语义，恢复焦点时还会覆盖 Shell 的原生光标状态。
  - 强制点：`src/modules/terminal/lib/cursorBlink.ts` 的 `shouldCursorBlink`；WebGPU/WebGL surface 的绘制条件、`setInputFocused` 与 blink timer；输入控制器和两种 surface 测试覆盖焦点组合与重绘。
  - 代码索引：见 [atlas/features/终端光标与焦点.md](../atlas/features/终端光标与焦点.md)；决策依据见 [decisions/2026-11-12-终端光标使用三层焦点.md](decisions/2026-11-12-终端光标使用三层焦点.md)。

- **INV-023** 修改 `ProviderEntry.id` 必须经过 `renameProvider`，拒绝空值和重名，并且不得由新 ID 重新推导 `keyringAccount`；改名后必须同步迁移 `autocompleteProvider` 与运行时密钥快照。
  - 违反代价：重名会被配置归一化静默丢弃，导致 Provider 和模型消失；重算钥匙串账户会让已保存 API Key 变成未配置；未迁移自动补全偏好会继续指向不存在的旧 ID。
  - 强制点：`src/modules/ai/config/providerRename.ts` 的 `renameProvider` 只替换 ID 并保留其余字段；`src/settings/sections/ModelsSection.tsx` 的 `updateProvider` 在保存后迁移偏好和密钥快照；`src/modules/ai/config/providerRename.test.ts` 覆盖空值、重名、未知 Provider、trim 与数据保留。
  - 代码索引：见 [atlas/features/AI模型配置.md](../atlas/features/AI模型配置.md)。

- **INV-024** 离开可见的模型设置分区、切换设置标签或关闭设置标签时，必须先刷新所有 Provider 与已有模型的自动保存表单并等待进行中的写入结束，再显示保存结果；任何表单保存失败时不得提示“已保存”。
  - 违反代价：用户刚修改字段就切走时会看到未落盘的旧配置；多个展开卡片和模型编辑器的并行写入会互相覆盖；校验失败却提示成功会让用户误以为配置已生效。
  - 强制点：`src/settings/modelSettingsAutosave.ts` 的 `isLeavingModelsSettings` 与 `settleModelAutosave`；`src/settings/SettingsView.tsx` 统一处理分区切换、标签可见性和卸载；`src/settings/sections/ModelsSection.tsx` 的配置写入队列与 Provider/模型表单 flush 注册；`src/settings/modelSettingsAutosave.test.ts` 覆盖离开判定、失败汇总与进行中保存等待。
  - 代码索引：见 [atlas/features/AI模型配置.md](../atlas/features/AI模型配置.md)、[atlas/features/设置页.md](../atlas/features/设置页.md)。

- **INV-025** Windows/macOS 的系统托盘必须在 i18n 初始化后、React 首次渲染前创建，并保留到进程结束；关闭或隐藏主窗口不得销毁托盘，也不得恢复 `tray_hide` 或等价的销毁接口。
  - 违反代价：主窗口可见时无法从托盘直接恢复或退出；若在 i18n 就绪前创建，原生菜单会使用错误语言的标签；若窗口隐藏时销毁托盘，窗口隐藏后用户将失去图形控制入口。
  - 强制点：`src/main.tsx` 在初始化完成后调用 `ensureTray()`；`src/app/lib/appTray.ts` 的 `minimizeToTray()` 只确认托盘存在后隐藏窗口；`src-tauri/src/modules/tray.rs` 仅暴露幂等的 `tray_show`，不再注册销毁命令；`src/app/lib/appTray.test.ts` 锁定创建先于隐藏及隐藏失败不销毁托盘。
  - 代码索引：见 [atlas/features/关闭窗口与系统托盘.md](../atlas/features/关闭窗口与系统托盘.md)；决策依据见 [decisions/2026-11-25-系统托盘启动时常驻.md](decisions/2026-11-25-系统托盘启动时常驻.md)。

- **INV-026** 高度受限的弹窗采用「固定头部 + 滚动列表」结构时，头部必须设置高度上限并允许自身滚动，列表区必须设置最小高度；禁止只靠外层 `max-height` 加 `overflow-hidden` 裁剪内容。
  - 违反代价：长标题或长元信息会把列表区压到 0 高度；外层截断后没有可滚动区域，鼠标滚轮失效，用户看不到也点不到列表内容。
  - 强制点：`src/modules/git-history/GitHistoryPane.tsx:900` 的头部 `max-h-[30vh] overflow-y-auto`；`:963` 和 `:1028` 的文件区 `min-h-[7rem]` 与内部滚动容器。同类「头部 + 列表」弹窗照此结构实现。
  - 代码索引：见 [atlas/features/Git历史与提交差异.md](../atlas/features/Git历史与提交差异.md)；坑点见 [pitfalls/2026-12-13-提交详情弹窗头部不封顶挤掉文件列表.md](pitfalls/2026-12-13-提交详情弹窗头部不封顶挤掉文件列表.md)。

- **INV-027** git 子进程环境必须用 `LC_MESSAGES=C` 保持 git 自身消息为英文，同时为 git 启动的钩子保留 UTF-8 字符 locale；禁止设置 `LC_ALL=C` 或任何把 `LC_CTYPE` 压成 C 的 locale 变量。
  - 违反代价：钩子脚本继承 C locale 后，GNU grep -P 的 Unicode 字符类无法编译，中文提交信息被误判为非中文并拒绝提交；若去掉 `LC_MESSAGES=C`，本地化的 git 报错会让 `classify_auth_error` 与 `nothing_to_commit` 的英文匹配失效。
  - 强制点：`src-tauri/src/modules/git/process.rs` 的 `apply_git_env` 移除 `LC_ALL` 并写入 `git_locale_env` 的结果；`git_locale_env` 从继承的 `LC_ALL`、`LC_CTYPE`、`LANG` 取第一个 UTF-8 locale 写入 `LC_CTYPE`，缺失时回退 `C.UTF-8` 或 macOS 的 `en_US.UTF-8`；单元测试锁定 `LC_ALL` 移除、`LC_MESSAGES=C` 与 `LC_CTYPE` 为 UTF-8。
  - 代码索引：见 [atlas/features/源代码管理.md](../atlas/features/源代码管理.md)；坑点见 [pitfalls/2026-12-26-LC_ALL导致中文提交钩子误判.md](pitfalls/2026-12-26-LC_ALL导致中文提交钩子误判.md)。
