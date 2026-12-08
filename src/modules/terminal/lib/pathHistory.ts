/** Minimum and maximum number of remembered paths allowed in settings. */
export const PATH_HISTORY_LIMIT_MIN = 1;
export const PATH_HISTORY_LIMIT_MAX = 100;
export const PATH_HISTORY_LIMIT_DEFAULT = 10;
/** Choices offered in Settings → General → Terminal. */
export const PATH_HISTORY_LIMIT_PRESETS = [5, 10, 20, 50, 100];

/**
 * Records the directory the user just left when the terminal's working
 * directory changes (most recent first, consecutive duplicates collapsed,
 * capped at the configured limit). This is the browser-history model:
 * C:\test -> C:\test1 records C:\test so it can be jumped back to.
 */
export function recordPathHistory(
  history: readonly string[],
  path: string,
  limit: number,
): string[] {
  if (!path) return [...history];
  const capped = Math.min(
    Math.max(Math.round(limit) || PATH_HISTORY_LIMIT_DEFAULT, 1),
    PATH_HISTORY_LIMIT_MAX,
  );
  const next = [path, ...history.filter((entry) => entry !== path)];
  return next.slice(0, capped);
}

/** Subsequence fuzzy filter for the history picker. */
export function filterPathHistory(
  history: readonly string[],
  term: string,
): string[] {
  const query = term.trim().toLowerCase();
  if (!query) return [...history];
  return history.filter((entry) => entry.toLowerCase().includes(query));
}

/** WSL mounts Windows drives here unless /etc/wsl.conf sets [automount] root. */
export const WSL_DEFAULT_AUTOMOUNT_ROOT = "/mnt/";

export type PathHistoryEnv =
  | { kind: "local" }
  | { kind: "wsl"; distro: string };

const WINDOWS_DRIVE_PATH = /^([a-zA-Z]):(?:\\|\/|$)/;

export function isWindowsDrivePath(path: string): boolean {
  return WINDOWS_DRIVE_PATH.test(path);
}

function normalizeMountRoot(root: string): string {
  const trimmed = root.trim() || WSL_DEFAULT_AUTOMOUNT_ROOT;
  const slashed = trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  return slashed.startsWith("/") ? slashed : `/${slashed}`;
}

/** `C:\a\b` -> `<root>c/a/b`; null when the path is not a Windows drive path. */
export function windowsPathToWsl(
  path: string,
  automountRoot: string,
): string | null {
  const match = WINDOWS_DRIVE_PATH.exec(path);
  if (!match) return null;
  const root = normalizeMountRoot(automountRoot);
  const rest = path
    .slice(match[0].length)
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  const mounted = `${root}${match[1].toLowerCase()}`;
  return rest ? `${mounted}/${rest}` : mounted;
}

/** `<root>c/a/b` -> `C:\a\b`; null when the path is not under the mount root. */
export function wslMountPathToWindows(
  path: string,
  automountRoot: string,
): string | null {
  const root = normalizeMountRoot(automountRoot);
  if (!path.startsWith(root)) return null;
  const rest = path.slice(root.length);
  const slash = rest.indexOf("/");
  const drive = slash === -1 ? rest : rest.slice(0, slash);
  if (drive.length !== 1 || !/[a-zA-Z]/.test(drive)) return null;
  const suffix = slash === -1 ? "" : rest.slice(slash + 1).replace(/\/+$/, "");
  const windows = `${drive.toUpperCase()}:\\`;
  return suffix ? windows + suffix.replace(/\//g, "\\") : windows;
}

function mountRoots(automountRoot: string): string[] {
  return normalizeMountRoot(automountRoot) === WSL_DEFAULT_AUTOMOUNT_ROOT
    ? [automountRoot]
    : [automountRoot, WSL_DEFAULT_AUTOMOUNT_ROOT];
}

/** Current-workspace spelling of one stored entry; null when the view hides it. */
function normalizeHistoryEntry(
  entry: string,
  env: PathHistoryEnv,
  automountRoot: string,
  roots: readonly string[],
): string | null {
  if (env.kind === "local") {
    if (isWindowsDrivePath(entry)) return entry;
    for (const root of roots) {
      const display = wslMountPathToWindows(entry, root);
      if (display) return display;
    }
    return null;
  }
  return isWindowsDrivePath(entry)
    ? windowsPathToWsl(entry, automountRoot)
    : entry;
}

/** Same directory spelled in either format compares equal in the current view. */
function historyDisplayKey(display: string, env: PathHistoryEnv): string {
  return env.kind === "local"
    ? display.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
    : display.replace(/\/+$/, "");
}

/**
 * Rewrites the shared history for the active workspace: Windows view keeps
 * Windows paths, folds mount paths back to drive paths and hides Linux-only
 * directories; WSL view keeps Linux paths and prefixes Windows paths with the
 * distro's automount root. Same directory recorded in both forms appears once.
 */
export function normalizePathHistoryForEnv(
  history: readonly string[],
  env: PathHistoryEnv,
  automountRoot: string,
): string[] {
  const roots = mountRoots(automountRoot);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of history) {
    const display = normalizeHistoryEntry(entry, env, automountRoot, roots);
    if (!display) continue;
    const key = historyDisplayKey(display, env);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(display);
  }
  return out;
}

/**
 * Drops stored entries whose directory the current workspace view could not
 * find on disk. `missing` holds normalized (visible) paths reported missing;
 * entries this view hides (e.g. Linux paths in a Windows workspace) stay
 * because their existence cannot be checked from here.
 */
export function pruneMissingPathHistory(
  history: readonly string[],
  env: PathHistoryEnv,
  automountRoot: string,
  missing: ReadonlySet<string>,
): string[] {
  if (missing.size === 0) return [...history];
  const roots = mountRoots(automountRoot);
  const missingKeys = new Set(
    [...missing].map((path) => historyDisplayKey(path, env)),
  );
  return history.filter((entry) => {
    const display = normalizeHistoryEntry(entry, env, automountRoot, roots);
    if (display === null) return true;
    return !missingKeys.has(historyDisplayKey(display, env));
  });
}
