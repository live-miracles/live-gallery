import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LevelReading } from '../shared/guest-protocol.js';
import { createAudioHealth, type AudioHealth } from './audio-health.js';
import type { AlertKind } from './alerts.js';

// Readings arrive every 100 ms, as from the guest.
function feed(health: AudioHealth, reading: LevelReading, fromMs: number, toMs: number) {
    let last = new Map<AlertKind, boolean>();
    for (let now = fromMs; now <= toMs; now += 100) {
        last = new Map(health.step(reading, now).map(({ kind, active }) => [kind, active]));
    }
    return last;
}

const loud: LevelReading = { left: -20, right: -20 };
const silence: LevelReading = { left: -100, right: -100 };

test('a box that had sound and goes silent alerts after 15 s', () => {
    const health = createAudioHealth();
    feed(health, loud, 1000, 2000);
    assert.equal(feed(health, silence, 2100, 17000).get('audio-silent'), false);
    assert.equal(feed(health, silence, 17100, 17200).get('audio-silent'), true);
});

test('a box that never had sound never alerts as silent', () => {
    const health = createAudioHealth();
    assert.equal(feed(health, silence, 1000, 40000).get('audio-silent'), false);
});

test('one channel missing alerts after 15 s', () => {
    const health = createAudioHealth();
    const leftOnly: LevelReading = { left: -20, right: -100 };
    assert.equal(feed(health, leftOnly, 1000, 15900).get('audio-channel-missing'), false);
    assert.equal(feed(health, leftOnly, 16000, 16100).get('audio-channel-missing'), true);
});

test('channels 20 dB apart alert as imbalance after 20 s', () => {
    const health = createAudioHealth();
    const lopsided: LevelReading = { left: -10, right: -30 };
    assert.equal(feed(health, lopsided, 1000, 20900).get('audio-imbalance'), false);
    assert.equal(feed(health, lopsided, 21000, 21100).get('audio-imbalance'), true);
});

test('five full-scale peaks within 7 s alert as clipping, at most one per second', () => {
    const health = createAudioHealth();
    const peak: LevelReading = { left: 0, right: -20 };
    // Peaks on every reading for 3.5 s count as four, one per second.
    assert.equal(feed(health, peak, 1000, 4500).get('audio-clipping'), false);
    assert.equal(feed(health, peak, 4600, 5000).get('audio-clipping'), true);
});

test('clipping clears once the peaks fall out of the 7 s window', () => {
    const health = createAudioHealth();
    // Peaks at 1, 2, 3, 4 and 5 s; the first leaves the window after 8 s.
    feed(health, { left: 0, right: 0 }, 1000, 5000);
    assert.equal(feed(health, loud, 5100, 8000).get('audio-clipping'), true);
    assert.equal(feed(health, loud, 8100, 8200).get('audio-clipping'), false);
});

test('three drops to silence within ten readings alert as dropouts', () => {
    const health = createAudioHealth();
    const states = [loud, silence, loud, silence, loud, silence].map((reading, index) =>
        health.step(reading, 1000 + index * 100),
    );
    const dropouts = states.map((changes) => changes.find((c) => c.kind === 'audio-dropouts'));
    assert.equal(dropouts[4]?.active, false);
    assert.equal(dropouts[5]?.active, true);
});

test('opposite-phase stereo alerts after 20 phase readings', () => {
    const health = createAudioHealth();
    const inverted: LevelReading = {
        left: -20,
        right: -20,
        phase: { correlation: -0.9, monoLossDb: -20 },
    };
    const results = Array.from({ length: 20 }, (_, index) =>
        health.step(inverted, 1000 + index * 500),
    );
    const phaseAt = (index: number) =>
        results[index].find((change) => change.kind === 'audio-phase-mismatch')?.active;
    assert.equal(phaseAt(18), false);
    assert.equal(phaseAt(19), true);
});

test('a reading without phase leaves the phase alert alone', () => {
    const health = createAudioHealth();
    const kinds = health.step(loud, 1000).map((change) => change.kind);
    assert.equal(kinds.includes('audio-phase-mismatch'), false);
});

test('phase turned off clears the phase alert and its history', () => {
    const health = createAudioHealth();
    const inverted: LevelReading = {
        left: -20,
        right: -20,
        phase: { correlation: -0.9, monoLossDb: -20 },
    };
    for (let index = 0; index < 20; index += 1) {
        health.step(inverted, 1000 + index * 500);
    }
    const off = health.step({ left: -20, right: -20, phase: null }, 11000);
    assert.deepEqual(
        off.find((change) => change.kind === 'audio-phase-mismatch'),
        { kind: 'audio-phase-mismatch', active: false },
    );
    const again = health.step(inverted, 11500);
    assert.equal(again.find((c) => c.kind === 'audio-phase-mismatch')?.active, false);
});
