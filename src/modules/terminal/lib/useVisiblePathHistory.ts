import { usePreferencesStore } from "@/modules/settings/preferences";
import { setPathHistory } from "@/modules/settings/store";
import {
  normalizePathHistoryForEnv,
  type PathHistoryEnv,
  pruneMissingPathHistory,
  WSL_DEFAULT_AUTOMOUNT_ROOT,
} from "@/modules/terminal/lib/pathHistory";
import { findMissingPathHistoryEntries } from "@/modules/terminal/lib/pathHistoryExistence";
import { useWorkspaceEnvStore, useWslAutomountRoot } from "@/modules/workspace";
import { useEffect, useMemo, useRef } from "react";

type ResolvedPathHistoryEnv = {
  env: PathHistoryEnv;
  automountRoot: string;
  /**
   * Safe to check paths against. A WSL view waits for the distro's automount
   * root because it prefixes Windows paths; a Windows view can always stat
   * its own drive paths locally.
   */
  resolved: boolean;
};

/** Workspace view shared by the picker, the palette and the cleanup scan. */
function usePathHistoryEnv(enabled = true): ResolvedPathHistoryEnv {
  const env = useWorkspaceEnvStore((s) => s.env);
  const lastWslDistro = usePreferencesStore((s) => s.lastWslDistro);
  const distro = env.kind === "wsl" ? env.distro : lastWslDistro;
  const resolvedRoot = useWslAutomountRoot(distro, enabled);
  return useMemo(
    () => ({
      env,
      automountRoot: resolvedRoot ?? WSL_DEFAULT_AUTOMOUNT_ROOT,
      resolved: env.kind === "local" || resolvedRoot !== null,
    }),
    [env, resolvedRoot],
  );
}

export function useVisiblePathHistory(
  history: readonly string[],
  enabled = true,
): string[] {
  const { env, automountRoot } = usePathHistoryEnv(enabled);
  return useMemo(
    () => normalizePathHistoryForEnv(history, env, automountRoot),
    [history, env, automountRoot],
  );
}

/**
 * History rows for the Ctrl+E picker. The first time the picker opens — once a
 * known distro's automount root is resolved — entries whose directory no
 * longer exists are removed from the stored history. The scan runs once per
 * open, never for the command palette (which does not call this hook).
 */
export function usePathHistoryPicker(open: boolean): string[] {
  const stored = usePreferencesStore((s) => s.pathHistory);
  const { env, automountRoot, resolved } = usePathHistoryEnv(open);
  const visible = useMemo(
    () => normalizePathHistoryForEnv(stored, env, automountRoot),
    [stored, env, automountRoot],
  );
  const latest = useRef({ env, automountRoot, visible });
  latest.current = { env, automountRoot, visible };
  // One scan per (open, view) pair; a late-resolved automount root rescans.
  const scannedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      scannedFor.current = null;
      return;
    }
    if (!resolved) return;
    const stamp =
      env.kind === "local"
        ? `local:${automountRoot}`
        : `wsl:${env.distro}:${automountRoot}`;
    if (scannedFor.current === stamp) return;
    scannedFor.current = stamp;
    const snapshot = latest.current;
    if (snapshot.visible.length === 0) return;
    let live = true;
    void findMissingPathHistoryEntries(snapshot.visible)
      .then((missing) => {
        if (!live || missing.size === 0) return;
        const current = usePreferencesStore.getState().pathHistory;
        const pruned = pruneMissingPathHistory(
          current,
          snapshot.env,
          snapshot.automountRoot,
          missing,
        );
        if (pruned.length !== current.length) void setPathHistory(pruned);
      })
      .catch(() => {
        /* a failed scan leaves the history untouched */
      });
    return () => {
      live = false;
    };
  }, [open, resolved, env, automountRoot]);

  return visible;
}
