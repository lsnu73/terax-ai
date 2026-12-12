import { getChunks, getOriginalDoc, type Chunk } from "@codemirror/merge";
import {
  Prec,
  RangeSetBuilder,
  type Extension,
  type Text,
} from "@codemirror/state";
import { GutterMarker, gutter } from "@codemirror/view";

function clampedLine(text: Text, pos: number) {
  return text.lineAt(Math.max(0, Math.min(pos, text.length)));
}

/**
 * B 侧（当前文档）被新增或改动的行，返回每行行首位置，按文档顺序升序。
 * fromB/toB 由 merge 包保证落在行边界，toB 可能越过文档末尾。
 */
export function addedLineStarts(chunks: readonly Chunk[], doc: Text): number[] {
  const starts: number[] = [];
  for (const chunk of chunks) {
    if (chunk.fromB >= chunk.toB) continue;
    const first = clampedLine(doc, chunk.fromB);
    const last = clampedLine(doc, chunk.toB - 1);
    for (let number = first.number; number <= last.number; number++) {
      starts.push(doc.line(number).from);
    }
  }
  return starts;
}

/** A 侧（原始文档）在该 chunk 中被删除的行数。 */
export function deletedLineCount(chunk: Chunk, original: Text): number {
  if (chunk.fromA >= chunk.toA) return 0;
  const first = clampedLine(original, chunk.fromA);
  const last = clampedLine(original, chunk.endA);
  return last.number - first.number + 1;
}

const addedMarker = new (class extends GutterMarker {
  elementClass = "cm-diffSignAdded";
})();

class DeletedSignMarker extends GutterMarker {
  constructor(readonly lines: number) {
    super();
  }

  eq(other: GutterMarker): boolean {
    return other instanceof DeletedSignMarker && other.lines === this.lines;
  }

  toDOM(): HTMLElement {
    const dom = document.createElement("div");
    dom.className = "cm-diffSignDeleted";
    for (let i = 0; i < this.lines; i++) {
      const row = document.createElement("span");
      row.className = "cm-diffSignRow";
      row.textContent = "-";
      dom.appendChild(row);
    }
    return dom;
  }
}

/**
 * 行号左侧的差异符号栏：新增/改动行显示 "+"，整块删除的行显示 "-"。
 * 放在最高优先级，保证排在最左侧（行号之前）。
 */
export function diffSignGutter(): Extension {
  return Prec.high(
    gutter({
      class: "cm-diffSignGutter",
      markers(view) {
        const builder = new RangeSetBuilder<GutterMarker>();
        const chunks = getChunks(view.state)?.chunks;
        if (!chunks || chunks.length === 0) return builder.finish();
        for (const start of addedLineStarts(chunks, view.state.doc)) {
          builder.add(start, start, addedMarker);
        }
        return builder.finish();
      },
      widgetMarker(view, _widget, block) {
        const chunks = getChunks(view.state)?.chunks;
        if (!chunks) return null;
        const chunk = chunks.find((c) => c.fromB === block.from);
        if (!chunk) return null;
        const lines = deletedLineCount(chunk, getOriginalDoc(view.state));
        return lines > 0 ? new DeletedSignMarker(lines) : null;
      },
    }),
  );
}
