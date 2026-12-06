/**
 * Directory for a respawned shell: an explicit request wins, then the live cwd
 * reported by shell integration, then the directory the session was first
 * spawned in.
 */
export function resolveRespawnCwd(
  requested: string | undefined,
  lastCwd: string | null,
  initialCwd: string | undefined,
): string | undefined {
  return requested ?? lastCwd ?? initialCwd;
}
