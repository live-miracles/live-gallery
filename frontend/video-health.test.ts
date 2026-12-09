import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MediaSample } from '../shared/guest-protocol.js';
import type { AlertKind } from './alerts.js';
import { createVideoHealth, type VideoHealth } from './video-health.js';

const base: MediaSample = {
    media: 0,
    playingEvents: 1,
    paused: false,
    ended: false,
    buffering: false,
    currentTime: 0,
};

// Samples every 500 ms, as from the guest. `sample` gives the sample at a time. Returns
// each alert's latest state and the latest playing report.
function run(
    health: VideoHealth,
    fromMs: number,
    toMs: number,
    sample: (now: number) => Partial<MediaSample>,
) {
    const alerts = new Map<AlertKind, boolean>();
    let playing: boolean | undefined;
    for (let now = fromMs; now <= toMs; now += 500) {
        const step = health.step({ ...base, ...sample(now) }, now);
        step.changes.forEach(({ kind, active }) => alerts.set(kind, active));
        playing = step.playing ?? playing;
    }
    return { alerts, playing };
}

const moving = (now: number) => ({ currentTime: now / 1000 });

test('a playing element reports playing once, then nothing while it keeps playing', () => {
    const health = createVideoHealth();
    assert.equal(health.step({ ...base, currentTime: 1 }, 1000).playing, true);
    assert.equal(health.step({ ...base, currentTime: 1.5 }, 1500).playing, undefined);
});

test('a picture stuck for 8 s alerts as frozen and stops counting as playing', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    const stuck = () => ({ currentTime: 5 });
    const before = run(health, 5500, 12500, stuck);
    assert.equal(before.alerts.get('video-frozen'), undefined);
    const after = run(health, 13000, 13000, stuck);
    assert.equal(after.alerts.get('video-frozen'), true);
    assert.equal(after.playing, false);
});

test('a picture stuck for over a minute is no longer frozen', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    const { alerts } = run(health, 5500, 66000, () => ({ currentTime: 5 }));
    assert.equal(alerts.get('video-frozen'), false);
});

test('a paused element is never frozen', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    const { alerts } = run(health, 5500, 30000, () => ({ currentTime: 5, paused: true }));
    assert.equal(alerts.get('video-frozen'), undefined);
});

test('resuming after a long pause restarts the stall clock', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    run(health, 5500, 30000, () => ({ currentTime: 5, paused: true }));
    const { alerts, playing } = run(health, 30500, 30500, () => ({
        currentTime: 5,
        playingEvents: 2,
    }));
    assert.equal(alerts.get('video-frozen'), undefined);
    assert.equal(playing, true);
});

test('buffering for 4 s alerts as buffering, not frozen', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    const stalled = () => ({ currentTime: 5, buffering: true });
    assert.equal(run(health, 5500, 9000, stalled).alerts.get('video-buffering'), undefined);
    const { alerts } = run(health, 9500, 14000, stalled);
    assert.equal(alerts.get('video-buffering'), true);
    assert.equal(alerts.get('video-frozen'), undefined);
});

test('five separate buffering stalls within a minute alert as repeated buffering', () => {
    const health = createVideoHealth();
    // Each 10 s: buffering for 1 s, then playing.
    const { alerts } = run(health, 1000, 51500, (now) => ({
        currentTime: now / 1000,
        buffering: now % 10000 < 1000,
    }));
    assert.equal(alerts.get('video-repeated-buffering'), true);
});

test('an element that has not started yet raises nothing', () => {
    const health = createVideoHealth();
    const { alerts, playing } = run(health, 1000, 20000, () => ({
        playingEvents: 0,
        buffering: true,
    }));
    assert.equal(alerts.size, 0);
    assert.equal(playing, false);
});

test('a replacement element starts its history afresh', () => {
    const health = createVideoHealth();
    run(health, 1000, 5000, moving);
    run(health, 5500, 12500, () => ({ currentTime: 5 }));
    // The old element would count as frozen from 13 s.
    const { alerts } = run(health, 13000, 13000, () => ({
        media: 1,
        playingEvents: 0,
        currentTime: 0,
    }));
    assert.equal(alerts.get('video-frozen'), undefined);
});
