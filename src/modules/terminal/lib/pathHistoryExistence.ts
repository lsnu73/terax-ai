import { currentWorkspaceEnv } from "@/modules/workspace";
import { invoke } from "@tauri-apps/api/core";

/**
 * Returns the subset of `paths` that is not an existing directory in the
 * current workspace. The backend only reports a definitive "not found" as
 * missing; permission errors and a stopped WSL distro keep the entry.
 */
export async function findMissingPathHistoryEntries(
  paths: readonly string[],
): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  const exists = await invoke<boolean[]>("fs_paths_exist", {
    paths: [...paths],
    workspace: currentWorkspaceEnv(),
  });
  return new Set(paths.filter((_, index) => !exists[index]));
}
