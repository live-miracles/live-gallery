import assert from "node:assert/strict";
import { test } from "node:test";
import { computeMainBoxLayout } from "./main-box-layout.js";

const grid = (otherCount: number, width: number, height: number) => {
  const { columns, mainSpan } = computeMainBoxLayout(otherCount, width, height);
  return { columns, mainSpan };
};

test("a few boxes stack in one column beside the main box", () => {
  assert.deepEqual(grid(2, 1920, 1000), {
    columns: 3,
    mainSpan: 2,
  });
  assert.deepEqual(grid(3, 1920, 1000), {
    columns: 4,
    mainSpan: 3,
  });
  assert.deepEqual(grid(4, 1920, 1000), {
    columns: 5,
    mainSpan: 4,
  });
});

test("more boxes also go below the main box", () => {
  assert.deepEqual(grid(7, 1920, 1000), {
    columns: 4,
    mainSpan: 3,
  });
});

test("in a tall window the others go below the main box", () => {
  assert.deepEqual(grid(2, 1000, 1900), {
    columns: 2,
    mainSpan: 2,
  });
});

test("the main box takes the main part of the window and the grid fits its width", () => {
  for (const [width, height] of [
    [1366, 700],
    [1920, 1000],
    [2560, 1380],
    [3840, 1000],
  ]) {
    for (let others = 1; others <= 60; others += 1) {
      const layout = computeMainBoxLayout(others, width, height);
      const name = `${others} others in ${width}x${height}`;
      // The widest single box: the window's width, or its height at 16:9.
      const single = Math.min(width, (height * 16) / 9);
      assert.ok(layout.mainBoxWidth > single * 0.5, `${name}: main too small`);
      assert.ok(layout.boxWidth >= 279, `${name}: others below 100%`);
      assert.ok(
        layout.columns * (layout.boxWidth + 8) <= width - 1,
        `${name}: too wide`,
      );
    }
  }
});

test("when the others cannot fit at 100%, the wall scrolls and keeps 100%", () => {
  assert.deepEqual(grid(40, 1920, 1000), {
    columns: 6,
    mainSpan: 4,
  });
});

test("on a wall that scrolls, the main box leaves room for a row below it", () => {
  for (const [width, height] of [
    [1000, 560],
    [1366, 700],
    [1920, 1000],
    [3840, 1000],
  ]) {
    const layout = computeMainBoxLayout(80, width, height);
    assert.ok((layout.mainSpan + 1) * layout.rowHeight <= height);
  }
});

test("a chosen size sets the other boxes and the main box takes the rest", () => {
  const layout = computeMainBoxLayout(3, 1920, 1000, 279);
  assert.equal(layout.boxWidth, 279);
  assert.equal(layout.columns, 6);
  assert.equal(layout.mainSpan, 5);
});

test("a window one box wide shows the main box first", () => {
  const layout = computeMainBoxLayout(3, 200, 600);
  assert.equal(layout.columns, 1);
  assert.equal(layout.mainSpan, 1);
  assert.equal(layout.boxWidth, 190);
});

test("up to 11 others fit a full HD window without scrolling", () => {
  for (let others = 1; others <= 11; others += 1) {
    const layout = computeMainBoxLayout(others, 1920, 1000);
    const cells = layout.mainSpan ** 2 + others;
    const rows = Math.max(layout.mainSpan, Math.ceil(cells / layout.columns));
    assert.ok(rows * layout.rowHeight <= 999, `${others} others too tall`);
  }
});
