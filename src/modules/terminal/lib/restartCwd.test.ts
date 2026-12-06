import { describe, expect, it } from "vitest";
import { resolveRespawnCwd } from "./restartCwd";

describe("resolveRespawnCwd", () => {
  it("prefers an explicit path over the tracked cwd", () => {
    expect(
      resolveRespawnCwd("C:/work/explicit", "C:/work/live", "C:/work/spawn"),
    ).toBe("C:/work/explicit");
  });

  it("keeps the latest tracked cwd when no path is requested", () => {
    expect(
      resolveRespawnCwd(undefined, "C:/work/terax-ai", "C:/work/easyTodo"),
    ).toBe("C:/work/terax-ai");
  });

  it("falls back to the spawn cwd before any cwd was reported", () => {
    expect(resolveRespawnCwd(undefined, null, "C:/work/spawn")).toBe(
      "C:/work/spawn",
    );
  });

  it("returns undefined when nothing is known", () => {
    expect(resolveRespawnCwd(undefined, null, undefined)).toBeUndefined();
  });
});
