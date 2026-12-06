import { sourceControl as enSourceControl } from "@/modules/i18n/locales/en/sourceControl";
import { sourceControlZh } from "@/modules/i18n/locales/zh/sourceControl";
import { describe, expect, it } from "vitest";
import { mutationFailureTitleKey } from "./useSourceControlPanel";

const ACTIONS_PREFIX = "sourceControl.actions.";

function actionKey(key: string): string {
  expect(key.startsWith(ACTIONS_PREFIX)).toBe(true);
  return key.slice(ACTIONS_PREFIX.length);
}

describe("mutationFailureTitleKey", () => {
  it("labels staging, unstaging and discarding separately", () => {
    expect(mutationFailureTitleKey("stage:src/a.ts")).toBe(
      "sourceControl.actions.stageFailed",
    );
    expect(mutationFailureTitleKey("stage:all")).toBe(
      "sourceControl.actions.stageFailed",
    );
    expect(mutationFailureTitleKey("unstage:src/a.ts")).toBe(
      "sourceControl.actions.unstageFailed",
    );
    expect(mutationFailureTitleKey("unstage:all")).toBe(
      "sourceControl.actions.unstageFailed",
    );
    expect(mutationFailureTitleKey("discard:src/a.ts")).toBe(
      "sourceControl.actions.discardFailed",
    );
    expect(mutationFailureTitleKey("discard:all")).toBe(
      "sourceControl.actions.discardFailed",
    );
  });

  it("does not confuse an unstage key with a stage key", () => {
    expect(mutationFailureTitleKey("unstage:stage:a.ts")).toBe(
      "sourceControl.actions.unstageFailed",
    );
  });

  it("handles Windows paths that contain colons", () => {
    expect(mutationFailureTitleKey("stage:C:/repo/a.ts")).toBe(
      "sourceControl.actions.stageFailed",
    );
  });

  it("falls back to a generic Git action title", () => {
    expect(mutationFailureTitleKey("checkout:main")).toBe(
      "sourceControl.actions.actionFailed",
    );
    expect(mutationFailureTitleKey("")).toBe(
      "sourceControl.actions.actionFailed",
    );
  });

  it("returns keys that exist in both locales", () => {
    for (const busyKey of [
      "stage:a",
      "unstage:a",
      "discard:a",
      "checkout:main",
    ]) {
      const suffix = actionKey(mutationFailureTitleKey(busyKey));
      expect(enSourceControl.actions).toHaveProperty(suffix);
      expect(sourceControlZh.actions).toHaveProperty(suffix);
    }
  });
});
