export type SearchTargetKind = "terminal" | "editor" | "git-history";

/** 过滤式搜索面板的根节点标记：Git 历史列表与提交详情弹层。 */
export const FILTER_SEARCH_PANE_ATTR = "data-git-history-pane";

/**
 * Git 历史是过滤式搜索：点击列表（含过滤后的提交）不应关闭搜索框，
 * 否则用户无法继续查看过滤结果。终端/编辑器是命中跳转式搜索，
 * 点击外部照常收起。
 */
export function keepsSearchOnPointerDown(
  kind: SearchTargetKind | null,
  insideFilterPane: boolean,
): boolean {
  return kind === "git-history" && insideFilterPane;
}
