import { describe, expect, it } from "vitest";
import { keepsSearchOnPointerDown } from "./searchDismiss";

describe("keepsSearchOnPointerDown", () => {
  it("keeps git history filtering open while clicking inside the pane", () => {
    expect(keepsSearchOnPointerDown("git-history", true)).toBe(true);
  });

  it("closes git history search when the click lands outside the pane", () => {
    expect(keepsSearchOnPointerDown("git-history", false)).toBe(false);
  });

  it("never keeps terminal or editor search open", () => {
    expect(keepsSearchOnPointerDown("terminal", true)).toBe(false);
    expect(keepsSearchOnPointerDown("terminal", false)).toBe(false);
    expect(keepsSearchOnPointerDown("editor", true)).toBe(false);
    expect(keepsSearchOnPointerDown("editor", false)).toBe(false);
  });

  it("closes when the tab has no search target", () => {
    expect(keepsSearchOnPointerDown(null, true)).toBe(false);
    expect(keepsSearchOnPointerDown(null, false)).toBe(false);
  });
});
