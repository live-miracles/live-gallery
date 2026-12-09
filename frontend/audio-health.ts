import type { LevelReading } from '../shared/guest-protocol.js';
import type { AlertKind } from './alerts.js';

// The audio alerts of one box, decided from its meter readings. Pure: the caller passes the
// time, so a test can drive it. docs/3-reference/1-alerts.md and the Settings dialog state
// these thresholds; keep them in step.

export type AlertChange = { kind: AlertKind; active: boolean };

export type AudioHealth = {
    // Feed every reading, in order. Returns the state of each audio alert the reading
    // decides; the phase alert is left out on readings that carry no phase.
    step(reading: LevelReading, now: number): AlertChange[];
};

const signalDb = -50;
const phaseSignalDb = -75;
const silentDb = -85;
const silentAlertMs = 15000;
const silentRecentSignalMs = 60 * 1000;
const channelMissingAlertMs = 15000;
const imbalanceDb = 20;
const imbalanceAlertMs = 20000;
const phaseMismatchCorrelation = -0.4;
const phaseMismatchMonoLossDb = -5;
const phaseMismatchAverageCorrelation = -0.35;
const phaseMismatchBadRatio = 0.6;
const phaseMismatchWindowRounds = 20;
const dropoutWindowRounds = 10;
const dropoutCount = 3;
// Clipping means reaching digital full scale. Mastered music routinely peaks between
// -1 and 0 dBFS, so a lower threshold flags normal loud audio as clipping.
export const audioClippingDb = 0;
const clippingWindowMs = 7000;
const clippingCooldownMs = 1000;
const clippingCount = 5;

type PhaseRound = { bad: boolean; correlation: number; monoLossDb: number };

export function createAudioHealth(): AudioHealth {
    // A box only alerts on silence or missing channels once it has had sound.
    let hasSignal = false;
    let wasSignal = false;
    let silentSince = 0;
    let lastNotSilentAt = 0;
    let channelMissingSince = 0;
    let imbalanceSince = 0;
    let phaseRounds: PhaseRound[] = [];
    let dropoutRounds: boolean[] = [];
    let clippingEvents: number[] = [];
    let lastClippingNoticeAt = -Infinity;

    // Running for `ms`, measured from `since`, which 0 means not running.
    const heldFor = (since: number, now: number, ms: number): boolean =>
        since !== 0 && now - since >= ms;

    function stepSilence(isSignal: boolean, isSilent: boolean, now: number): boolean {
        if (isSignal || !(hasSignal && isSilent)) {
            lastNotSilentAt = now;
            silentSince = 0;
            return false;
        }
        silentSince ||= now;
        return (
            heldFor(silentSince, now, silentAlertMs) &&
            now - lastNotSilentAt <= silentRecentSignalMs
        );
    }

    function stepPhase(reading: LevelReading, bothChannelsAudible: boolean): boolean {
        const phase = reading.phase;
        if (!phase || !hasSignal || !bothChannelsAudible) {
            phaseRounds = [];
            return false;
        }

        phaseRounds.push({
            bad:
                phase.correlation <= phaseMismatchCorrelation &&
                phase.monoLossDb <= phaseMismatchMonoLossDb,
            correlation: phase.correlation,
            monoLossDb: phase.monoLossDb,
        });
        phaseRounds = phaseRounds.slice(-phaseMismatchWindowRounds);
        if (phaseRounds.length < phaseMismatchWindowRounds) {
            return false;
        }

        const average = (values: number[]): number =>
            values.reduce((sum, value) => sum + value, 0) / values.length;
        return (
            phaseRounds.filter((round) => round.bad).length / phaseRounds.length >=
                phaseMismatchBadRatio &&
            average(phaseRounds.map((round) => round.correlation)) <=
                phaseMismatchAverageCorrelation &&
            average(phaseRounds.map((round) => round.monoLossDb)) <= phaseMismatchMonoLossDb
        );
    }

    function stepClipping(isClipping: boolean, now: number): boolean {
        if (isClipping && now - lastClippingNoticeAt >= clippingCooldownMs) {
            clippingEvents.push(now);
            lastClippingNoticeAt = now;
        }
        clippingEvents = clippingEvents.filter((time) => now - time <= clippingWindowMs);
        return clippingEvents.length >= clippingCount;
    }

    return {
        step(reading, now) {
            const { left, right } = reading;
            const db = Math.max(left, right);
            const isSignal = db > signalDb;
            const isSilent = db < silentDb;
            const leftSignal = left > signalDb;
            const rightSignal = right > signalDb;
            const oneChannelMissing =
                (leftSignal && right < silentDb) || (rightSignal && left < silentDb);

            const silent = stepSilence(isSignal, isSilent, now);
            if (isSignal) {
                hasSignal = true;
            }

            channelMissingSince = hasSignal && oneChannelMissing ? channelMissingSince || now : 0;
            const imbalanced =
                hasSignal && leftSignal && rightSignal && Math.abs(left - right) >= imbalanceDb;
            imbalanceSince = imbalanced ? imbalanceSince || now : 0;

            dropoutRounds.push(hasSignal && wasSignal && isSilent);
            dropoutRounds = dropoutRounds.slice(-dropoutWindowRounds);
            wasSignal = isSignal;

            const changes: AlertChange[] = [
                { kind: 'audio-silent', active: silent },
                {
                    kind: 'audio-channel-missing',
                    active: heldFor(channelMissingSince, now, channelMissingAlertMs),
                },
                { kind: 'audio-imbalance', active: heldFor(imbalanceSince, now, imbalanceAlertMs) },
                {
                    kind: 'audio-dropouts',
                    active: dropoutRounds.filter(Boolean).length >= dropoutCount,
                },
                { kind: 'audio-clipping', active: stepClipping(db >= audioClippingDb, now) },
            ];
            if (reading.phase !== undefined) {
                const audible = left > phaseSignalDb && right > phaseSignalDb;
                changes.push({ kind: 'audio-phase-mismatch', active: stepPhase(reading, audible) });
            }
            return changes;
        },
    };
}
