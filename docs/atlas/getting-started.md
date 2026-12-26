# 开发指南

- 最后校验：2026-12-26
- 验证平台：Windows 11，Git Bash

> 目标：新人照做即可跑起来。本页命令均实际执行过；未执行的构建与发布命令已显式标记。

## 前置要求

- Node.js 22 或更高版本，本机验证版本为 23.5.0。
- pnpm 11.9.0，只使用 pnpm，不混用 npm、npx 或 yarn。
- Rust stable 与 Cargo，本机验证版本为 1.98.1。
- 当前平台的 [Tauri 前置依赖](https://tauri.app/start/prerequisites/)。
- Windows 需要 WebView2；Linux 需要 GTK3 与 WebKitGTK 4.1 等桌面依赖。

## 一次性初始化

在仓库根目录执行：

```bash
pnpm install --frozen-lockfile
```

已于 2026-10-30 本机验证，锁文件未发生变化，workspace 依赖安装完成。

## 启动完整桌面应用

```bash
pnpm tauri dev
```

该命令先构建开发版 CLI sidecar，再启动 Vite 和 Rust 应用。预期看到：

- Vite 输出本地地址 `http://localhost:1420/`。
- 原生 Terax 窗口显示，而不是只打开浏览器页面。
- 启动终端出现 PTY 打开日志。

已于 2026-10-30 本机验证，Vite 就绪，`target\debug\terax.exe` 启动并成功打开首个 PowerShell PTY。验证后已停止本次启动的开发进程。日常开发结束时在启动终端按 Ctrl+C。

只需要调试前端资源图时可单独运行 `pnpm dev`，但完整 IPC、PTY 和原生窗口功能需要 `pnpm tauri dev`。

## 常用命令

以下命令均在仓库根目录执行，Rust 命令中的目录切换已写在命令内。

| 用途 | 命令 | 2026-10-30 本机结果 |
|---|---|---|
| 前端 Lint | `pnpm lint` | 命令完成，报告 79 条现有警告 |
| 类型检查 | `pnpm check-types` | 通过 |
| 前端测试 | `pnpm test` | 220 个文件通过，1 个跳过；2025 项通过，1 项跳过 |
| 前端生产构建 | `pnpm build` | 通过，产物写入 `dist/` |
| Rust Clippy | `cd src-tauri && cargo clippy --all-targets --locked -- -D warnings` | 未通过，见环境问题排查 |
| Rust 测试 | `cd src-tauri && cargo test --locked` | 531 项通过，1 项因 Windows symlink 权限失败 |
| Atlas 漂移检查 | `bash <skill目录>/scripts/check-drift.sh <仓库根目录>` | 用法示例，路径需替换为本机实际位置 |

测试契约和需要补测试的核心子系统见 [../contributing/testing.md](../contributing/testing.md)。

## 调试

- Vite、Rust、PTY 和应用启动日志都输出在运行 `pnpm tauri dev` 的终端中。
- 主窗口保持隐藏，直到前端初始化完成后调用 `window.show()`。如果进程仍在但窗口不出现，先检查 `src/main.tsx` 的初始化是否抛出异常。
- 上述窗口问题的历史根因和排查路径见 [../lore/map.md](../lore/map.md) 的「前端主应用」条目。
- 终端性能诊断和专用 profiling 命令见 [../../TERAX.md](../../TERAX.md)，普通功能调试不必先启动这些重型工具。

## 部署发布

本地构建安装包：

```bash
pnpm tauri build
```

?未经本机验证。该命令会执行 CLI release 构建、前端生产构建、Rust release 编译和安装包打包。配置声明的产物目录为 `src-tauri/target/release/bundle/`。正式发布还需要对应平台签名与更新凭据，不要在文档或命令行中写入密钥。

### 同步版本与创建标签

查看全部参数：

```bash
pnpm release:version --help
```

只同步版本文件，以下示例以 `0.9.1` 为例：

```bash
pnpm release:version 0.9.1
pnpm release:version --minor
node scripts/release-version.mjs --check v0.9.1
```

脚本会同步 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的 `[package]` 与 `[workspace.package]`，以及 `src-tauri/Cargo.lock` 中 `terax`、`terax-cli`、`terax-control-protocol` 三个工作区包，共七处版本；不会修改独立版本的 `packages/ghostty-core` 包或第三方依赖版本。

- 版本可带 `V`/`v` 前缀，格式为 `x.y.z` 或 `x.y.z-预发布标识`；`--major`/`-M`、`--minor`/`-m`、`--patch`/`-p` 按当前稳定版本累加，累加只接受稳定版本。
- `--check [版本]` 只读校验七处版本一致；带版本参数时同时校验是否与期望版本一致，`v0.9.1` 与 `0.9.1` 都接受。
- 若 `src-tauri/crates/*/Cargo.toml` 出现显式 `version = "..."` 且不在脚本的 `VERSION_FILES` 中，脚本会拒绝执行。

如需同时创建发布提交和标签，在干净工作区执行：

```bash
pnpm release:version 0.9.1 --commit
```

该命令只暂存四个版本文件，创建 `chore(release): 发布 v0.9.1` 提交和 `v0.9.1` 标签，不会自动推送；`--commit` 已默认创建标签，`--tag` 仅可与 `--commit` 一起使用，单独使用会报错。脚本会拒绝不干净的工作区，以及已存在的 `v0.9.1`、`V0.9.1`、`0.9.1` 同名标签。版本同步、提交和标签流程已在临时仓库测试，本次未在真实仓库创建发布提交或标签。

确认提交和标签后手动推送。以下命令会触发公开发布，本次未执行：

```bash
git push origin main
git push origin v0.9.1
```

推送 `v*` 标签后，GitHub Actions 先通过 `git ls-remote` 查询 origin 上的稳定 `vX.Y.Z` 标签并按数值版本比较，只让最高版本继续；同时推送多个标签时，较低版本任务会成功跳过，不安装依赖、不编译、不创建 Release。最高版本任务再校验 tag 与全部版本文件一致，随后构建 Windows NSIS 安装包、签名和 latest.json。校验失败或远端标签查询失败会阻止发布。安装包发布后，工作流根据合并 PR 自动生成分类发行版说明并写回 Release，无需手动编辑；分类规则见 `.github/release.yml`，PR 可使用 `enhancement`、`bug`、`performance`、`documentation` 等标签，标记 `ignore-for-release` 的 PR 不会进入说明。

## 环境问题排查

| 症状 | 原因 | 处理 |
|---|---|---|
| 进程存在但主窗口不出现 | 前端顶层初始化失败，窗口未执行到 `show()` | 查看启动终端异常，并核对 `src/main.tsx` 的初始化链 |
| Windows 提示缺少 WebView2 | 系统没有所需运行时 | 按 Tauri 指引安装 WebView2；安装器下载引导需要网络 |
| Linux 构建缺少 GTK 或 WebKitGTK | 原生依赖未安装 | 按当前发行版的 Tauri 前置依赖说明安装 |
| Clippy 在 `src-tauri/src/modules/workspace.rs:448` 报 `chunks_exact_to_as_chunks` | 当前 Rust 1.98.1 将该警告纳入检查，命令又使用 `-D warnings` | 这是当前源码验证结果，需单独修复源码后再运行，不要用文档命令绕过 |
| `authorize_spawn_cwd_blocks_symlink_escape` 报 OS error 1314 | Windows 当前用户没有创建 symlink 的权限 | 在具备 symlink 权限的测试环境重跑；本机结果为其余 531 项通过 |

## 已知环境坑

- 前端开发服务器可用不代表完整桌面应用可用，原生功能必须验证 `pnpm tauri dev`。
- Windows 的 symlink 测试权限与代码是否通过前端测试无关，Rust 测试需要单独运行。
- 不要为了让 Clippy 命令变绿而移除 `-D warnings`，应先处理具体源码告警。
