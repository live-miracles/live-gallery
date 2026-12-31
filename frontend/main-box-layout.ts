import {
  boxBaseWidth,
  boxMargin,
  boxOuterHeight,
  fitBoxWidth,
  roundingSlack,
} from "./fit-layout.js";

// The wall with one main box: a grid of equal cells whose first `mainSpan` columns and rows,
// at the top left, hold the main box. The other boxes take one cell each, first to its
// right, then below it.
export type MainBoxLayout = {
  boxWidth: number;
  mainBoxWidth: number;
  columns: number;
  rowHeight: number;
  mainSpan: number;
};

// In Fit the main box is at least this much of the widest box the window could show, so it
// always takes the main part of the screen.
const minMainShare = 0.6;

// Lays out a main box and `otherCount` others, choosing the grid whose pictures cover the
// most of the window. Like Fit, it never makes the others smaller than 100%: past that the
// wall scrolls. With `chosenBoxWidth` (Fit off) the others keep that size and the main box is
// as large as the rest of the window allows.
export function computeMainBoxLayout(
  otherCount: number,
  availableWidth: number,
  availableHeight: number,
  chosenBoxWidth?: number,
): MainBoxLayout {
  const width = availableWidth - roundingSlack;
  const height = availableHeight - roundingSlack;
  const minBoxWidth = Math.min(
    chosenBoxWidth ?? boxBaseWidth,
    width - boxMargin,
  );
  const minMainWidth = fitBoxWidth(width, height, 1, 1) * minMainShare;
  const maxColumns = Math.max(1, Math.floor(width / (minBoxWidth + boxMargin)));

  let best: MainBoxLayout | null = null;
  let bestArea = 0;
  for (
    let columns = chosenBoxWidth === undefined ? 2 : maxColumns;
    columns <= maxColumns;
    columns += 1
  ) {
    for (let span = 2; span <= columns; span += 1) {
      const rows = rowsNeeded(otherCount, columns, span);
      const widest = Math.floor(fitBoxWidth(width, height, columns, rows));
      if (widest < minBoxWidth) {
        continue;
      }
      const layout = makeLayout(
        chosenBoxWidth === undefined ? widest : minBoxWidth,
        columns,
        span,
      );
      if (
        chosenBoxWidth === undefined &&
        (layout.mainBoxWidth < minMainWidth ||
          leavesFewBoxesTiny(otherCount, columns, span))
      ) {
        continue;
      }
      const area = layout.mainBoxWidth ** 2 + otherCount * layout.boxWidth ** 2;
      if (area > bestArea) {
        best = layout;
        bestArea = area;
      }
    }
  }
  if (best) {
    return best;
  }

  // Not everything fits, so the wall scrolls: the smallest main box that still takes the
  // main part of the window, with room for a row below it if there can be.
  const boxWidth =
    chosenBoxWidth === undefined
      ? Math.max(minBoxWidth, Math.floor(width / maxColumns - boxMargin))
      : minBoxWidth;
  const rowHeight = boxOuterHeight(boxWidth);
  let span = Math.min(2, maxColumns);
  while (
    span < maxColumns - 1 &&
    span * (boxWidth + boxMargin) - boxMargin < minMainWidth &&
    (span + 2) * rowHeight <= height
  ) {
    span += 1;
  }
  return makeLayout(boxWidth, maxColumns, span);
}

function rowsNeeded(otherCount: number, columns: number, span: number): number {
  const beside = span * (columns - span);
  return span + Math.ceil(Math.max(0, otherCount - beside) / columns);
}

// A few boxes in a strip or row meant for more would be tiny next to empty space. The
// 2-cell main box is the way out: it leaves the others the most room.
function leavesFewBoxesTiny(
  otherCount: number,
  columns: number,
  span: number,
): boolean {
  if (span === 2 && columns <= 3) {
    return false;
  }
  const firstStrip = span < columns ? span * (columns - span) : columns;
  return otherCount < firstStrip;
}

// The main box is as wide as its cells or, since the meter and border do not scale with the
// picture, a few pixels less so that it is not taller than them.
function makeLayout(
  boxWidth: number,
  columns: number,
  mainSpan: number,
): MainBoxLayout {
  const rowHeight = boxOuterHeight(boxWidth);
  return {
    boxWidth,
    mainBoxWidth: Math.floor(
      fitBoxWidth(
        mainSpan * (boxWidth + boxMargin),
        mainSpan * rowHeight,
        1,
        1,
      ),
    ),
    columns,
    rowHeight,
    mainSpan,
  };
}
