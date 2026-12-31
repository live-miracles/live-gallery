// The audio meter's rules: its colour ranges, where a level sits on the bar, and the peak
// line. app.ts draws them.

export const meterFloorDb = -91;

type MeterRange = { min: number; max: number; fraction: number; color: string };

// Each range takes a fixed share of the bar, so the loud end gets more room than its dB span.
export const meterRanges: readonly MeterRange[] = [
  { min: -91, max: -90, fraction: 0.07, color: "#006a00" },
  { min: -90, max: -36, fraction: 0.28, color: "#006a00" },
  { min: -36, max: -18, fraction: 0.25, color: "#00b000" },
  { min: -18, max: -6, fraction: 0.25, color: "#00ff00" },
  { min: -6, max: -1, fraction: 0.12, color: "#ffff00" },
  { min: -1, max: 0, fraction: 0.03, color: "#ff0000" },
];

// The height of a level, from 0 (bottom) to 1 (top), and the colour of the range it is in.
export function meterPosition(db: number): { height: number; color: string } {
  let height = 0;
  let color = meterRanges[0].color;
  for (const range of meterRanges) {
    if (db <= range.min) {
      break;
    }
    const filled =
      (Math.min(db, range.max) - range.min) / (range.max - range.min);
    height += filled * range.fraction;
    color = range.color;
  }
  return { height, color };
}

export type Peak = { db: number; heldUntil: number };

const peakHoldMs = 3000;
const peakFallDbPerSecond = 10;

// A peak stays where the level reached, then sinks until it meets the level again.
export function nextPeak(
  peak: Peak,
  levelDb: number,
  now: number,
  elapsedMs: number,
): Peak {
  if (levelDb >= peak.db) {
    return { db: levelDb, heldUntil: now + peakHoldMs };
  }
  if (now < peak.heldUntil) {
    return peak;
  }
  const db = peak.db - (elapsedMs / 1000) * peakFallDbPerSecond;
  return { db: Math.max(levelDb, db), heldUntil: peak.heldUntil };
}
