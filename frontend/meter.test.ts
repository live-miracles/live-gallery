import assert from "node:assert/strict";
import { test } from "node:test";
import { meterPosition, nextPeak } from "./meter.js";

test("a peak stays put for 3 seconds after the level drops", () => {
  const peak = nextPeak({ db: -60, heldUntil: 0 }, -10, 1000, 33);
  assert.equal(nextPeak(peak, -50, 3999, 33).db, -10);
});

test("after the hold a peak sinks by 10 dB a second", () => {
  const peak = nextPeak({ db: -60, heldUntil: 0 }, -10, 1000, 33);
  assert.equal(nextPeak(peak, -50, 4000, 200).db, -12);
});

test("a sinking peak stops at the current level", () => {
  assert.equal(nextPeak({ db: -20, heldUntil: 0 }, -21, 5000, 250).db, -21);
});

test("a louder level moves the peak up and restarts the hold", () => {
  const peak = nextPeak({ db: -10, heldUntil: 2000 }, -4, 1500, 33);
  assert.deepEqual(peak, { db: -4, heldUntil: 4500 });
});

test("a level sits in its colour range on the bar", () => {
  const middleOfBrightGreen = meterPosition(-12);
  assert.equal(middleOfBrightGreen.height.toFixed(3), "0.725");
  assert.equal(middleOfBrightGreen.color, "#00ff00");
  assert.equal(meterPosition(-91).height, 0);
  assert.equal(meterPosition(3).height.toFixed(3), "1.000");
  assert.equal(meterPosition(3).color, "#ff0000");
});
