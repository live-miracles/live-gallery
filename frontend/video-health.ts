import type { MediaSample } from '../shared/guest-protocol.js';
import type { AlertChange } from './audio-health.js';

// The video alerts of one box and whether it counts as playing, decided from the playback
// samples its guest sends. Pure: the caller passes the time, so a test can drive it.
// docs/3-reference/1-alerts.md and the Settings dialog state these thresholds; keep them in
// step.

export type VideoHealthStep = {
    // Only the video alerts that changed on this sample.
    changes: AlertChange[];
    // Set only when it changed (and on the first sample).
    playing?: boolean;
};

export type VideoHealth = {
    // Feed every sample, in order.
    step(sample: MediaSample, now: number): VideoHealthStep;
};

const bufferingAlertMs = 4000;
const repeatedBufferingWindowMs = 60000;
const repeatedBufferingCount = 5;
const frozenAlertMs = 8000;
// A picture stuck for longer than this is a stopped stream, not a frozen one.
const frozenAlertMaxMs = 60 * 1000;
// A box counts as playing only while its playback time keeps moving. The same 8 s as the
// frozen alert, so a stuck picture never looks live.
const playbackStaleMs = frozenAlertMs;

export function createVideoHealth(): VideoHealth {
    let media: number | null = null;
    let playingEvents = 0;
    // The element has played at least once, so a stall is worth reporting.
    let started = false;
    let lastTime = 0;
    let lastTimeChangedAt = 0;
    let bufferingSince = 0;
    let wasBuffering = false;
    let bufferingEvents: number[] = [];
    let buffering = false;
    let repeatedBuffering = false;
    let frozen = false;
    let playing: boolean | null = null;

    return {
        step(sample, now) {
            // A new element starts its playback history afresh; buffering events stay.
            if (sample.media !== media) {
                media = sample.media;
                playingEvents = 0;
                started = false;
                lastTime = sample.currentTime;
                lastTimeChangedAt = now;
                bufferingSince = 0;
                wasBuffering = false;
            }

            // A 'playing' event restarts the stall clock, as playback has just resumed.
            if (sample.playingEvents !== playingEvents || sample.currentTime !== lastTime) {
                playingEvents = sample.playingEvents;
                started = true;
                lastTime = sample.currentTime;
                lastTimeChangedAt = now;
            }

            const expectedPlaying = started && !sample.paused && !sample.ended;
            const isBuffering = expectedPlaying && sample.buffering;
            bufferingSince = isBuffering ? bufferingSince || now : 0;
            if (isBuffering && !wasBuffering) {
                bufferingEvents.push(now);
            }
            wasBuffering = isBuffering;
            bufferingEvents = bufferingEvents.filter(
                (time) => now - time <= repeatedBufferingWindowMs,
            );

            const stalledForMs = now - lastTimeChangedAt;
            const next = {
                repeatedBuffering: bufferingEvents.length >= repeatedBufferingCount,
                buffering: bufferingSince !== 0 && now - bufferingSince >= bufferingAlertMs,
                frozen: false,
            };
            next.frozen =
                expectedPlaying &&
                !next.buffering &&
                stalledForMs >= frozenAlertMs &&
                stalledForMs <= frozenAlertMaxMs;

            const changes: AlertChange[] = [];
            if (next.repeatedBuffering !== repeatedBuffering) {
                changes.push({ kind: 'video-repeated-buffering', active: next.repeatedBuffering });
            }
            if (next.buffering !== buffering) {
                changes.push({ kind: 'video-buffering', active: next.buffering });
            }
            if (next.frozen !== frozen) {
                changes.push({ kind: 'video-frozen', active: next.frozen });
            }
            ({ repeatedBuffering, buffering, frozen } = next);

            const nextPlaying = expectedPlaying && stalledForMs < playbackStaleMs;
            const result: VideoHealthStep = { changes };
            if (nextPlaying !== playing) {
                playing = nextPlaying;
                result.playing = nextPlaying;
            }
            return result;
        },
    };
}
