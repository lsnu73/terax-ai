import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const VERSION_FILES = {
  packageJson: "package.json",
  tauriConfig: "src-tauri/tauri.conf.json",
  cargoToml: "src-tauri/Cargo.toml",
  cargoLock: "src-tauri/Cargo.lock",
};

export const CARGO_VERSION_SECTIONS = ["package", "workspace.package"];

export const WORKSPACE_PACKAGES = ["terax", "terax-cli", "terax-control-protocol"];

const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const USAGE = `用法：
  node scripts/release-version.mjs <版本> [--commit]
  node scripts/release-version.mjs --major|--minor|--patch [--commit]
  node scripts/release-version.mjs --check [版本]
  node scripts/release-version.mjs --help

更新：
  默认        把 package.json、Tauri 配置、Cargo 清单与 Cargo.lock 的七处版本更新为指定版本
  --commit    更新版本、提交版本文件并创建 Tag
  --tag       与 --commit 一起使用；单独使用会报错（--commit 已默认创建 Tag）

快捷累加：
  --major, -M  大版本 +1（中版本与修订归零）
  --minor, -m  中版本 +1（修订归零）
  --patch, -p  小版本 +1

其他：
  --check [版本]  只检查版本文件与可选版本是否一致
  --help, -h      显示本说明
  版本可以带 V/v 前缀，格式 x.y.z 或 x.y.z-预发布标识；累加只接受 x.y.z 稳定版本。`;

export function normalizeVersion(value) {
  let version = value.trim();
  if (version.startsWith("v") || version.startsWith("V")) version = version.slice(1);
  const match = VERSION_PATTERN.exec(version);
  if (match === null) {
    throw new Error(`版本号必须是 x.y.z 或 x.y.z-预发布标识，收到：${value}`);
  }
  const prerelease = match[4];
  if (prerelease) {
    for (const identifier of prerelease.split(".")) {
      if (/^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith("0")) {
        throw new Error(`预发布数字标识不能以 0 开头，收到：${value}`);
      }
    }
  }
  return version;
}

export function nextVersion(current, kind) {
  const version = normalizeVersion(current);
  if (!STABLE_VERSION.test(version)) {
    throw new Error(`版本累加只支持 x.y.z 稳定版本，当前版本：${current}`);
  }
  let [major, minor, patch] = version.split(".").map(Number);
  if (kind === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === "minor") {
    minor += 1;
    patch = 0;
  } else if (kind === "patch") {
    patch += 1;
  } else {
    throw new Error(`未知的版本累加类型：${kind}`);
  }
  return `${major}.${minor}.${patch}`;
}

export function tagFor(version) {
  return `v${normalizeVersion(version)}`;
}

function stripCarriageReturn(line) {
  return line.endsWith("\r") ? line.slice(0, -1) : line;
}

function readJsonVersion(text, file) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} 不是合法 JSON：${error.message}`);
  }
  if (typeof data.version !== "string") {
    throw new Error(`${file} 缺少字符串类型的 version 字段`);
  }
  return data.version;
}

function updateJsonVersion(text, version, file) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} 不是合法 JSON：${error.message}`);
  }
  if (typeof data.version !== "string") {
    throw new Error(`${file} 缺少字符串类型的 version 字段`);
  }
  data.version = version;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return `${JSON.stringify(data, null, 2).replaceAll("\n", eol)}${eol}`;
}

function findTomlSection(text, section) {
  const headers = [...text.matchAll(/^[ \t]*\[([^\]]+)\][ \t]*\r?$/gm)];
  const matches = headers.filter((match) => match[1].trim() === section);
  if (matches.length === 0) {
    throw new Error(`Cargo.toml 缺少 [${section}] 段`);
  }
  if (matches.length > 1) {
    throw new Error(`Cargo.toml 的 [${section}] 段必须且只能出现一次，实际找到 ${matches.length} 个`);
  }
  const match = matches[0];
  const start = match.index + match[0].length;
  const next = headers.find((header) => header.index > match.index);
  return { start, end: next?.index ?? text.length };
}

function tomlSectionVersion(text, section) {
  const { start, end } = findTomlSection(text, section);
  const body = text.slice(start, end);
  const matches = [...body.matchAll(/^[ \t]*version[ \t]*=[ \t]*"([^"]+)"[ \t]*\r?$/gm)];
  if (matches.length !== 1) {
    throw new Error(`Cargo.toml 的 [${section}] 必须且只能包含一个 version，实际找到 ${matches.length} 个`);
  }
  return matches[0][1];
}

function updateTomlSectionVersion(text, section, version) {
  const { start, end } = findTomlSection(text, section);
  const body = text.slice(start, end);
  const pattern = /^([ \t]*version[ \t]*=[ \t]*")[^"]+("[ \t]*\r?)$/gm;
  const matches = [...body.matchAll(pattern)];
  if (matches.length !== 1) {
    throw new Error(`Cargo.toml 的 [${section}] 必须且只能包含一个 version，实际找到 ${matches.length} 个`);
  }
  return text.slice(0, start) + body.replace(pattern, `$1${version}$2`) + text.slice(end);
}

export function readProjectVersion(text) {
  const versions = CARGO_VERSION_SECTIONS.map((section) => normalizeVersion(tomlSectionVersion(text, section)));
  if (versions[0] !== versions[1]) {
    throw new Error(
      `Cargo.toml 的 [package] 与 [workspace.package] 版本不一致：${versions[0]} / ${versions[1]}`,
    );
  }
  return versions[0];
}

export function updateProjectVersion(text, version) {
  const normalized = normalizeVersion(version);
  let updated = text;
  for (const section of CARGO_VERSION_SECTIONS) {
    updated = updateTomlSectionVersion(updated, section, normalized);
  }
  return updated;
}

function parseLockPackages(text) {
  const lines = text.split("\n");
  const packages = [];
  let current = null;
  const flush = () => {
    if (current !== null) {
      packages.push(current);
      current = null;
    }
  };
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = stripCarriageReturn(lines[index]).trim();
    if (trimmed === "[[package]]") {
      flush();
      current = { name: null, version: null, versionLine: null };
      continue;
    }
    if (trimmed.startsWith("[")) {
      flush();
      continue;
    }
    if (current === null) continue;
    const nameMatch = /^name\s*=\s*"([^"]+)"\s*$/.exec(trimmed);
    if (nameMatch !== null) {
      current.name = nameMatch[1];
      continue;
    }
    const versionMatch = /^version\s*=\s*"([^"]+)"\s*$/.exec(trimmed);
    if (versionMatch !== null) {
      current.version = versionMatch[1];
      current.versionLine = index;
    }
  }
  flush();
  return { lines, packages };
}

function collectWorkspaceLockPackages(packages) {
  const workspace = new Map();
  const missing = [];
  const duplicated = [];
  for (const name of WORKSPACE_PACKAGES) {
    const matches = packages.filter((pkg) => pkg.name === name);
    if (matches.length === 0) {
      missing.push(name);
      continue;
    }
    if (matches.length > 1) {
      duplicated.push(name);
      continue;
    }
    if (matches[0].version === null) {
      throw new Error(`Cargo.lock 中的 ${name} 缺少 version`);
    }
    workspace.set(name, matches[0]);
  }
  if (missing.length > 0) {
    throw new Error(`Cargo.lock 缺少工作区包：${missing.join(", ")}`);
  }
  if (duplicated.length > 0) {
    throw new Error(`Cargo.lock 中工作区包重复：${duplicated.join(", ")}`);
  }
  return workspace;
}

export function readLockVersion(text) {
  const { packages } = parseLockPackages(text);
  const workspace = collectWorkspaceLockPackages(packages);
  const versions = new Set();
  const details = [];
  for (const name of WORKSPACE_PACKAGES) {
    const version = normalizeVersion(workspace.get(name).version);
    versions.add(version);
    details.push(`${name}: ${version}`);
  }
  if (versions.size !== 1) {
    throw new Error(`Cargo.lock 工作区包版本不一致：\n${details.join("\n")}`);
  }
  return [...versions][0];
}

export function updateLockVersion(text, version) {
  const normalized = normalizeVersion(version);
  const { lines, packages } = parseLockPackages(text);
  const workspace = collectWorkspaceLockPackages(packages);
  for (const name of WORKSPACE_PACKAGES) {
    const index = workspace.get(name).versionLine;
    const raw = lines[index];
    const hasCR = raw.endsWith("\r");
    const body = hasCR ? raw.slice(0, -1) : raw;
    lines[index] =
      body.replace(/^(\s*version\s*=\s*")[^"]*(")/, `$1${normalized}$2`) + (hasCR ? "\r" : "");
  }
  return lines.join("\n");
}

export function readVersionFiles(repositoryRoot = root) {
  return Object.fromEntries(
    Object.entries(VERSION_FILES).map(([key, file]) => [
      key,
      readFileSync(resolve(repositoryRoot, file), "utf8"),
    ]),
  );
}

function findVersionCrateFiles(repositoryRoot) {
  const files = [];
  const cratesRoot = resolve(repositoryRoot, "src-tauri", "crates");
  let entries;
  try {
    entries = readdirSync(cratesRoot, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return files;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = resolve(cratesRoot, entry.name, "Cargo.toml");
    let text;
    try {
      text = readFileSync(manifestPath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (/^\s*version\s*=\s*["']/m.test(text)) {
      files.push(relative(repositoryRoot, manifestPath).replaceAll("\\", "/"));
    }
  }
  return files;
}

export function assertRegisteredVersionFiles(repositoryRoot) {
  const registered = new Set(Object.values(VERSION_FILES));
  const unexpected = findVersionCrateFiles(repositoryRoot).filter((file) => !registered.has(file));
  if (unexpected.length > 0) {
    throw new Error(`发现未登记的版本文件，请加入 VERSION_FILES：\n${unexpected.join("\n")}`);
  }
}

export function inspectVersions(files) {
  const lock = parseLockPackages(files.cargoLock);
  const workspace = collectWorkspaceLockPackages(lock.packages);
  return [
    { file: VERSION_FILES.packageJson, version: readJsonVersion(files.packageJson, VERSION_FILES.packageJson) },
    { file: VERSION_FILES.tauriConfig, version: readJsonVersion(files.tauriConfig, VERSION_FILES.tauriConfig) },
    ...CARGO_VERSION_SECTIONS.map((section) => ({
      file: `${VERSION_FILES.cargoToml} [${section}]`,
      version: tomlSectionVersion(files.cargoToml, section),
    })),
    ...WORKSPACE_PACKAGES.map((name) => ({
      file: `${VERSION_FILES.cargoLock} (${name})`,
      version: workspace.get(name).version,
    })),
  ];
}

export function assertVersionConsistency(files, expectedVersion) {
  const entries = inspectVersions(files);
  const versions = new Set();
  const details = [];
  for (const entry of entries) {
    if (typeof entry.version !== "string") {
      throw new Error(`版本文件缺少 version 字段：${entry.file}`);
    }
    const version = normalizeVersion(entry.version);
    versions.add(version);
    details.push(`${entry.file}: ${version}`);
  }
  if (versions.size !== 1) {
    throw new Error(`版本不一致：\n${details.join("\n")}`);
  }

  const version = [...versions][0];
  if (expectedVersion) {
    const expected = normalizeVersion(expectedVersion);
    if (version !== expected) {
      throw new Error(`版本 ${version} 与期望值 ${expected} 不一致`);
    }
  }
  return version;
}

export function updateVersions(files, version) {
  const normalized = normalizeVersion(version);
  const updated = {
    packageJson: updateJsonVersion(files.packageJson, normalized, VERSION_FILES.packageJson),
    tauriConfig: updateJsonVersion(files.tauriConfig, normalized, VERSION_FILES.tauriConfig),
    cargoToml: updateProjectVersion(files.cargoToml, normalized),
    cargoLock: updateLockVersion(files.cargoLock, normalized),
  };
  assertVersionConsistency(updated, normalized);
  return updated;
}

function parseArgs(args) {
  const options = { check: false, commit: false, tag: false, bump: null, help: false, positional: [] };
  for (const arg of args) {
    if (arg === "--check") options.check = true;
    else if (arg === "--commit") options.commit = true;
    else if (arg === "--tag") options.tag = true;
    else if (arg === "--major" || arg === "-M") options.bump = "major";
    else if (arg === "--minor" || arg === "-m") options.bump = "minor";
    else if (arg === "--patch" || arg === "-p") options.bump = "patch";
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`未知参数：${arg}\n\n${USAGE}`);
    else options.positional.push(arg);
  }
  if (options.help) return options;
  if (options.positional.length > 1) throw new Error(USAGE);
  if (options.check) {
    if (options.commit || options.tag || options.bump) {
      throw new Error(`--check 不能与 --commit、--tag 或版本累加同时使用\n\n${USAGE}`);
    }
    return options;
  }
  if (options.bump && options.positional.length > 0) {
    throw new Error(`版本号与 --major/--minor/--patch 只能二选一\n\n${USAGE}`);
  }
  if (options.tag && !options.commit) {
    throw new Error(`--tag 必须与 --commit 一起使用\n\n${USAGE}`);
  }
  if (!options.bump && options.positional.length !== 1) {
    throw new Error(`需要指定版本号或使用 --major/--minor/--patch\n\n${USAGE}`);
  }
  if (options.commit) options.tag = true;
  return options;
}

function runGit(repositoryRoot, args, allowedStatuses = [0]) {
  const result = spawnSync("git", args, {
    cwd: repositoryRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw new Error(`无法执行 git：${result.error.message}`);
  if (!allowedStatuses.includes(result.status)) {
    const detail = result.stderr.trim() || result.stdout.trim();
    throw new Error(`git ${args.join(" ")} 失败${detail ? `：\n${detail}` : ""}`);
  }
  return result;
}

function prepareGitRelease(repositoryRoot, version, tag) {
  if (runGit(repositoryRoot, ["status", "--porcelain"]).stdout.trim()) {
    throw new Error("创建发布提交前，工作区必须干净");
  }
  if (tag) {
    for (const tagName of [`v${version}`, `V${version}`, version]) {
      const existing = runGit(
        repositoryRoot,
        ["show-ref", "--verify", "--quiet", `refs/tags/${tagName}`],
        [0, 1],
      );
      if (existing.status === 0) throw new Error(`Tag ${tagName} 已存在`);
    }
  }
}

function commitAndTag(repositoryRoot, version, tag) {
  const files = Object.values(VERSION_FILES);
  runGit(repositoryRoot, ["add", "--", ...files]);
  runGit(repositoryRoot, ["commit", "-m", `chore(release): 发布 v${version}`, "--", ...files]);
  if (tag) runGit(repositoryRoot, ["tag", `v${version}`]);
}

export function runCli(args, repositoryRoot = root) {
  const options = parseArgs(args);
  if (options.help) {
    console.log(USAGE);
    return;
  }
  assertRegisteredVersionFiles(repositoryRoot);
  const files = readVersionFiles(repositoryRoot);

  if (options.check) {
    const version = assertVersionConsistency(files, options.positional[0]);
    const expected = options.positional[0] ? "，与期望值一致" : "";
    console.log(`版本 ${version} 一致${expected}`);
    return;
  }

  const currentVersion = normalizeVersion(readJsonVersion(files.packageJson, VERSION_FILES.packageJson));
  const version = options.bump
    ? nextVersion(currentVersion, options.bump)
    : normalizeVersion(options.positional[0]);
  const updated = updateVersions(files, version);
  const changed = Object.keys(VERSION_FILES).filter((key) => updated[key] !== files[key]);
  if (changed.length === 0 && (options.commit || options.tag)) {
    throw new Error(`版本已经是 ${version}，没有创建发布提交`);
  }
  if (options.commit) prepareGitRelease(repositoryRoot, version, options.tag);

  for (const key of changed) {
    writeFileSync(resolve(repositoryRoot, VERSION_FILES[key]), updated[key], "utf8");
  }
  assertVersionConsistency(readVersionFiles(repositoryRoot), version);

  if (options.commit) commitAndTag(repositoryRoot, version, options.tag);

  if (changed.length === 0) console.log(`版本已经是 ${version}`);
  else console.log(`已更新 ${changed.length} 个版本文件到 ${version}`);
  if (options.commit) console.log(`已创建提交 chore(release): 发布 v${version}`);
  if (options.tag) console.log(`已创建 Tag v${version}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
