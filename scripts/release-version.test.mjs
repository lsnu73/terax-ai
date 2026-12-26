import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  VERSION_FILES,
  assertRegisteredVersionFiles,
  assertVersionConsistency,
  inspectVersions,
  nextVersion,
  normalizeVersion,
  readVersionFiles,
  tagFor,
} from "./release-version.mjs";

const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = [];

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), "terax-release-version-"));
  fixtures.push(root);
  mkdirSync(join(root, "src-tauri"), { recursive: true });
  mkdirSync(join(root, "scripts"), { recursive: true });
  for (const file of Object.values(VERSION_FILES)) {
    cpSync(join(sourceRoot, file), join(root, file));
  }
  cpSync(
    join(sourceRoot, "scripts/release-version.mjs"),
    join(root, "scripts/release-version.mjs"),
  );
  return root;
}

function runRelease(root, args) {
  return spawnSync(process.execPath, ["scripts/release-version.mjs", ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function runGit(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

function initializeGit(root) {
  runGit(root, ["init"]);
  runGit(root, ["config", "user.name", "Release Test"]);
  runGit(root, ["config", "user.email", "release-test@example.com"]);
  runGit(root, ["add", "."]);
  runGit(root, ["commit", "-m", "test fixture"]);
}

function fileSnapshot(root) {
  return Object.values(VERSION_FILES).map((file) => readFileSync(join(root, file), "utf8"));
}

function lockBlock(text, packageName) {
  return text
    .split(/(?=^\[\[package\]\]$)/m)
    .find((block) => block.includes(`name = "${packageName}"`));
}

afterEach(() => {
  while (fixtures.length) rmSync(fixtures.pop(), { recursive: true, force: true });
});

describe("version helpers", () => {
  it("normalizes v-prefixed and prerelease versions", () => {
    expect(normalizeVersion(" v1.2.3 ")).toBe("1.2.3");
    expect(normalizeVersion("V1.2.3-beta.1")).toBe("1.2.3-beta.1");
    expect(tagFor("v1.2.3")).toBe("v1.2.3");
  });

  it.each(["1.2", "01.2.3", "1.2.3+build", "abc"])(
    "rejects invalid version %s",
    (version) => {
      expect(() => normalizeVersion(version)).toThrow(
        "版本号必须是 x.y.z 或 x.y.z-预发布标识",
      );
    },
  );

  it("rejects prerelease numeric identifiers with leading zeros", () => {
    expect(() => normalizeVersion("1.2.3-01")).toThrow("预发布数字标识不能以 0 开头");
  });

  it("bumps stable versions and rejects prerelease bumps", () => {
    expect(nextVersion("1.2.9", "major")).toBe("2.0.0");
    expect(nextVersion("1.2.9", "minor")).toBe("1.3.0");
    expect(nextVersion("1.2.9", "patch")).toBe("1.2.10");
    expect(() => nextVersion("1.2.3-beta.1", "patch")).toThrow(
      "版本累加只支持 x.y.z 稳定版本",
    );
    expect(() => nextVersion("1.2.3", "unknown")).toThrow("未知的版本累加类型");
  });
});

describe("release version synchronization", () => {
  it("updates every application version without changing dependency versions", () => {
    const root = createFixture();
    const before = readFileSync(join(root, VERSION_FILES.cargoLock), "utf8");
    const serdeBefore = lockBlock(before, "serde");

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status, result.stderr).toBe(0);
    const files = readVersionFiles(root);
    expect(assertVersionConsistency(files, "v1.2.3")).toBe("1.2.3");
    expect(inspectVersions(files)).toHaveLength(7);
    const after = readFileSync(join(root, VERSION_FILES.cargoLock), "utf8");
    expect(lockBlock(after, "serde")).toBe(serdeBefore);
  });

  it("accepts an explicit prerelease version", () => {
    const root = createFixture();

    const result = runRelease(root, ["v1.2.3-beta.1"]);

    expect(result.status, result.stderr).toBe(0);
    expect(assertVersionConsistency(readVersionFiles(root))).toBe("1.2.3-beta.1");
    expect(inspectVersions(readVersionFiles(root))).toHaveLength(7);
  });

  it.each([
    ["--major", "2.0.0"],
    ["--minor", "1.3.0"],
    ["--patch", "1.2.10"],
    ["-M", "2.0.0"],
    ["-m", "1.3.0"],
    ["-p", "1.2.10"],
  ])("bumps the stable version with %s", (flag, expected) => {
    const root = createFixture();

    const result = runRelease(root, [flag]);

    expect(result.status, result.stderr).toBe(0);
    expect(assertVersionConsistency(readVersionFiles(root))).toBe(expected);
  });

  it("rejects bumping a prerelease version", () => {
    const root = createFixture();
    expect(runRelease(root, ["1.2.3-beta.1"]).status).toBe(0);
    const before = fileSnapshot(root);

    const result = runRelease(root, ["--patch"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("版本累加只支持 x.y.z 稳定版本");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("is idempotent when the version is already synchronized", () => {
    const root = createFixture();
    expect(runRelease(root, ["1.2.3"]).status).toBe(0);
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("版本已经是 1.2.3");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("preserves CRLF line endings in every version file", () => {
    const root = createFixture();
    for (const file of Object.values(VERSION_FILES)) {
      const path = join(root, file);
      writeFileSync(path, readFileSync(path, "utf8").replaceAll(/\r?\n/g, "\r\n"));
    }

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status, result.stderr).toBe(0);
    expect(assertVersionConsistency(readVersionFiles(root))).toBe("1.2.3");
    for (const file of Object.values(VERSION_FILES)) {
      expect(readFileSync(join(root, file), "utf8")).not.toMatch(/(?<!\r)\n/);
    }
  });

  it("checks consistent versions and rejects tag mismatches", () => {
    const root = createFixture();
    const version = assertVersionConsistency(readVersionFiles(root));

    const validTag = runRelease(root, ["--check", `v${version}`]);
    const validBare = runRelease(root, ["--check", version]);
    const invalid = runRelease(root, ["--check", "v9.9.9"]);

    expect(validTag.status, validTag.stderr).toBe(0);
    expect(validBare.status, validBare.stderr).toBe(0);
    expect(validTag.stdout).toContain("与期望值一致");
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain("不一致");
  });

  it("rejects drift without modifying files", () => {
    const root = createFixture();
    const configPath = join(root, VERSION_FILES.tauriConfig);
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    config.version = "9.9.9";
    writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
    const before = fileSnapshot(root);

    const result = runRelease(root, ["--check"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("版本不一致");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it.each(["1.2", "01.2.3", "1.2.3+build", "abc"])(
    "rejects invalid version %s before writing",
    (version) => {
      const root = createFixture();
      const before = fileSnapshot(root);

      const result = runRelease(root, [version]);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("版本号必须是 x.y.z 或 x.y.z-预发布标识");
      expect(fileSnapshot(root)).toEqual(before);
    },
  );

  it("rejects prerelease leading zeros before writing", () => {
    const root = createFixture();
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3-01"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("预发布数字标识不能以 0 开头");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("rejects a missing target before writing any file", () => {
    const root = createFixture();
    const manifestPath = join(root, VERSION_FILES.cargoToml);
    const manifest = readFileSync(manifestPath, "utf8");
    writeFileSync(
      manifestPath,
      manifest.replace(/\[workspace\.package\]\r?\nversion = "[^"]+"/, "[workspace.package]"),
    );
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Cargo.toml 的 [workspace.package] 必须且只能包含一个 version",
    );
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("rejects duplicate local lock packages before writing any file", () => {
    const root = createFixture();
    const lockPath = join(root, VERSION_FILES.cargoLock);
    const lock = readFileSync(lockPath, "utf8");
    writeFileSync(lockPath, `${lock}\n${lockBlock(lock, "terax")}`);
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Cargo.lock 中工作区包重复：terax");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("rejects workspace crates with explicit unregistered versions", () => {
    const root = createFixture();
    const cratesDir = join(root, "src-tauri", "crates");
    mkdirSync(join(cratesDir, "extra"), { recursive: true });
    writeFileSync(
      join(cratesDir, "extra", "Cargo.toml"),
      '[package]\nname = "extra"\nversion = "0.1.0"\n',
    );
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("发现未登记的版本文件");
    expect(result.stderr).toContain("src-tauri/crates/extra/Cargo.toml");
    expect(fileSnapshot(root)).toEqual(before);
  });

  it("allows workspace crates that inherit version.workspace", () => {
    const root = createFixture();
    const cratesDir = join(root, "src-tauri", "crates");
    mkdirSync(join(cratesDir, "terax-cli"), { recursive: true });
    writeFileSync(
      join(cratesDir, "terax-cli", "Cargo.toml"),
      '[package]\nname = "terax-cli"\nversion.workspace = true\n',
    );

    expect(() => assertRegisteredVersionFiles(root)).not.toThrow();
    expect(runRelease(root, ["1.2.3"]).status).toBe(0);
  });

  it("prints usage with --help", () => {
    const root = createFixture();

    const result = runRelease(root, ["--help"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("用法：");
    expect(result.stdout).toContain("--major, -M");
  });
});

describe("release git safety", () => {
  it("creates a clean release commit and tag when --commit is passed", () => {
    const root = createFixture();
    initializeGit(root);

    const result = runRelease(root, ["9.9.9", "--commit"]);

    expect(result.status, result.stderr).toBe(0);
    expect(runGit(root, ["status", "--porcelain"])).toBe("");
    expect(runGit(root, ["log", "-1", "--pretty=%s"])).toBe(
      "chore(release): 发布 v9.9.9",
    );
    expect(runGit(root, ["rev-parse", "v9.9.9^{commit}"])).toBe(
      runGit(root, ["rev-parse", "HEAD"]),
    );
    expect(assertVersionConsistency(readVersionFiles(root))).toBe("9.9.9");
    expect(result.stdout).toContain("已创建提交 chore(release): 发布 v9.9.9");
    expect(result.stdout).toContain("已创建 Tag v9.9.9");
  });

  it("accepts --tag together with --commit", () => {
    const root = createFixture();
    initializeGit(root);

    const result = runRelease(root, ["9.9.9", "--commit", "--tag"]);

    expect(result.status, result.stderr).toBe(0);
    expect(runGit(root, ["rev-parse", "v9.9.9^{commit}"])).toBe(
      runGit(root, ["rev-parse", "HEAD"]),
    );
  });

  it("rejects a dirty worktree before changing versions", () => {
    const root = createFixture();
    initializeGit(root);
    writeFileSync(join(root, "unrelated.txt"), "do not include\n");
    const before = fileSnapshot(root);

    const result = runRelease(root, ["9.9.9", "--commit"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("工作区必须干净");
    expect(fileSnapshot(root)).toEqual(before);
    expect(runGit(root, ["log", "-1", "--pretty=%s"])).toBe("test fixture");
  });

  it.each(["v9.9.9", "V9.9.9", "9.9.9"])(
    "rejects an existing %s tag before changing versions",
    (tag) => {
      const root = createFixture();
      initializeGit(root);
      runGit(root, ["tag", tag]);
      const before = fileSnapshot(root);

      const result = runRelease(root, ["9.9.9", "--commit", "--tag"]);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Tag");
      expect(result.stderr).toContain("已存在");
      expect(fileSnapshot(root)).toEqual(before);
    },
  );

  it("rejects a release commit when the version is already synchronized", () => {
    const root = createFixture();
    initializeGit(root);
    const version = assertVersionConsistency(readVersionFiles(root));

    const result = runRelease(root, [version, "--commit"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("没有创建发布提交");
    expect(runGit(root, ["log", "-1", "--pretty=%s"])).toBe("test fixture");
  });

  it("requires --commit with --tag", () => {
    const root = createFixture();
    const before = fileSnapshot(root);

    const result = runRelease(root, ["1.2.3", "--tag"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--tag 必须与 --commit 一起使用");
    expect(fileSnapshot(root)).toEqual(before);
  });
});
