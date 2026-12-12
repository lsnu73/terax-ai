import { Chunk } from "@codemirror/merge";
import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { addedLineStarts, deletedLineCount } from "./diffSigns";

function text(value: string): Text {
  return Text.of(value.split("\n"));
}

function lineNumbers(starts: number[], doc: Text): number[] {
  return starts.map((pos) => doc.lineAt(pos).number);
}

describe("addedLineStarts", () => {
  it("returns nothing for identical documents", () => {
    const a = text("a\nb\nc");
    const b = text("a\nb\nc");
    expect(addedLineStarts(Chunk.build(a, b), b)).toEqual([]);
  });

  it("marks every inserted line in the new document", () => {
    const a = text("a\nc");
    const b = text("a\nb1\nb2\nc");
    expect(lineNumbers(addedLineStarts(Chunk.build(a, b), b), b)).toEqual([
      2, 3,
    ]);
  });

  it("marks replaced lines as added", () => {
    const a = text("a\nold\nz");
    const b = text("a\nnew\nz");
    expect(lineNumbers(addedLineStarts(Chunk.build(a, b), b), b)).toEqual([2]);
  });

  it("returns no line starts for a pure deletion", () => {
    const a = text("a\nb\nc");
    const b = text("a\nc");
    expect(addedLineStarts(Chunk.build(a, b), b)).toEqual([]);
  });

  it("keeps line starts ascending across multiple chunks", () => {
    const a = text("a\nx\nc\ny\ne");
    const b = text("a\nx2\nc\ny2\ne");
    const starts = addedLineStarts(Chunk.build(a, b), b);
    expect(starts).toEqual([...starts].sort((left, right) => left - right));
    expect(lineNumbers(starts, b)).toEqual([2, 4]);
  });
});

describe("deletedLineCount", () => {
  it("counts the removed lines of a pure deletion", () => {
    const a = text("a\nb1\nb2\nc");
    const b = text("a\nc");
    const chunks = Chunk.build(a, b);
    expect(chunks).toHaveLength(1);
    expect(deletedLineCount(chunks[0], a)).toBe(2);
  });

  it("returns zero for a pure insertion", () => {
    const a = text("a\nc");
    const b = text("a\nb\nc");
    const chunks = Chunk.build(a, b);
    expect(deletedLineCount(chunks[0], a)).toBe(0);
  });

  it("counts the original side of a replacement", () => {
    const a = text("a\nold1\nold2\nz");
    const b = text("a\nnew\nz");
    const chunks = Chunk.build(a, b);
    expect(deletedLineCount(chunks[0], a)).toBe(2);
  });
});
