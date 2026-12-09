import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GalleryCommand, GuestConfig } from '../shared/guest-protocol.js';
import type { AlertKind } from './alerts.js';
import { createBoxSession, type GuestRequest, type GuestView } from './box-session.js';
import type { BoxSignal } from './wall.js';

// A stand-in for Electron's <webview>: records what the session does to it and lets a test
// fire its events.
function fakeView() {
    const listeners = new Map<string, (event?: unknown) => void>();
    const view = {
        src: '',
        sent: [] as GalleryCommand[],
        reloads: 0,
        getAttribute: () => view.src || null,
        send: (_channel: string, command: GalleryCommand) => {
            view.sent.push(command);
        },
        reloadIgnoringCache: () => {
            view.reloads += 1;
        },
        addEventListener: (type: string, listener: (event?: unknown) => void) => {
            listeners.set(type, listener);
        },
        fire: (type: string, event?: unknown) => listeners.get(type)?.(event),
        message: (channel: string, payload?: unknown) =>
            listeners.get('ipc-message')?.({ channel, args: [payload] }),
    };
    return view;
}

const config: GuestConfig = {
    muted: true,
    levels: true,
    phaseMetrics: true,
    monoOutput: false,
    autoLive: true,
};

function setup() {
    const view = fakeView();
    const signals: (BoxSignal | null)[] = [];
    const playback: boolean[] = [];
    const alerts: { kind: AlertKind; active: boolean }[] = [];
    const cleared: string[] = [];
    const meter: string[] = [];
    const requests: GuestRequest[] = [];
    let now = 1000;
    const session = createBoxSession({
        boxId: 'box-1',
        view: view as GuestView,
        config: () => config,
        now: () => now,
        signals: {
            set: (_id, signal) => signals.push(signal),
            onPlayback: (_id, playing) => playback.push(playing),
        },
        alerts: {
            set: (_id, kind, active) => alerts.push({ kind, active }),
            clearBox: (id) => cleared.push(id),
        },
        meter: {
            show: (reading) => meter.push(`show ${reading.left}`),
            clear: () => meter.push('clear'),
        },
        onRequest: (request) => requests.push(request),
    });
    const advance = (ms: number) => {
        now += ms;
    };
    return { view, session, signals, playback, alerts, cleared, meter, requests, advance };
}

test('loading a source navigates the webview and shows the box as starting', () => {
    const { view, session, signals } = setup();
    session.load('https://example.com/a');
    assert.equal(view.src, 'https://example.com/a');
    assert.deepEqual(signals, ['loading']);
});

test('commands wait for the page, then go before the current config', () => {
    const { view, session } = setup();
    session.load('https://example.com/a');
    session.send({ type: 'max-volume' });
    assert.deepEqual(view.sent, []);
    view.fire('dom-ready');
    assert.deepEqual(view.sent, [{ type: 'max-volume' }, { type: 'configure', ...config }]);
});

test('config changes before the page is ready are not queued', () => {
    const { view, session } = setup();
    session.load('https://example.com/a');
    session.syncConfig();
    session.syncConfig();
    view.fire('dom-ready');
    assert.deepEqual(view.sent, [{ type: 'configure', ...config }]);
});

test('every page load, a reload included, gets the config again', () => {
    const { view, session } = setup();
    session.load('https://example.com/a');
    view.fire('dom-ready');
    session.load('https://example.com/a', true);
    view.fire('dom-ready');
    assert.equal(view.reloads, 1);
    assert.equal(view.sent.filter((command) => command.type === 'configure').length, 2);
});

test('loading the same source again without force leaves the page alone', () => {
    const { view, session, signals, cleared } = setup();
    session.load('https://example.com/a');
    view.fire('dom-ready');
    session.load('https://example.com/a');
    assert.equal(view.reloads, 0);
    assert.deepEqual(signals, ['loading']);
    assert.deepEqual(cleared, ['box-1']);
});

test('a reload clears the alerts and the meter and shows the box as starting', () => {
    const { view, session, signals, cleared, meter } = setup();
    session.load('https://example.com/a');
    view.fire('dom-ready');
    meter.length = 0;
    session.load('https://example.com/a', true);
    assert.deepEqual(cleared, ['box-1', 'box-1']);
    assert.deepEqual(meter, ['clear']);
    assert.deepEqual(signals, ['loading', 'loading']);
});

test('an aborted load is not a failure, any other main-frame failure is', () => {
    const { view, session, signals } = setup();
    session.load('https://example.com/a');
    view.fire('did-fail-load', {
        errorCode: -3,
        errorDescription: 'ERR_ABORTED',
        isMainFrame: true,
    });
    assert.deepEqual(signals, ['loading']);
    view.fire('did-fail-load', { errorCode: -105, errorDescription: 'NAME', isMainFrame: true });
    assert.deepEqual(signals, ['loading', 'failed']);
});

test('meter readings reach the meter and the audio alerts', () => {
    const { view, session, meter, alerts } = setup();
    session.load('https://example.com/a');
    view.message('gallery-level', { left: -20, right: -20 });
    assert.deepEqual(meter, ['clear', 'show -20']);
    assert.deepEqual(
        alerts.find((alert) => alert.kind === 'audio-silent'),
        {
            kind: 'audio-silent',
            active: false,
        },
    );
});

test('playback samples report the box playing', () => {
    const { view, session, playback } = setup();
    session.load('https://example.com/a');
    view.message('gallery-media', {
        media: 0,
        playingEvents: 1,
        paused: false,
        ended: false,
        buffering: false,
        currentTime: 3,
    });
    assert.deepEqual(playback, [true]);
});

test('a reset forgets health history, so a stall restarts its clock', () => {
    const { view, session, alerts, advance } = setup();
    session.load('https://example.com/a');
    const sample = {
        media: 0,
        playingEvents: 1,
        paused: false,
        ended: false,
        buffering: false,
        currentTime: 3,
    };
    view.message('gallery-media', sample);
    advance(7000);
    session.resetHealth();
    view.message('gallery-media', sample);
    advance(2000);
    view.message('gallery-media', sample);
    assert.equal(
        alerts.some((alert) => alert.kind === 'video-frozen'),
        false,
    );
});

test('guest requests reach the app', () => {
    const { view, session, requests } = setup();
    session.load('https://example.com/a');
    view.message('gallery-escape');
    view.message('gallery-screen-share-ended');
    assert.deepEqual(requests, [{ type: 'escape' }, { type: 'screen-share-ended' }]);
});

test('a removed box ignores its fading page', () => {
    const { view, session, alerts, signals, meter } = setup();
    session.load('https://example.com/a');
    session.dispose();
    alerts.length = 0;
    meter.length = 0;
    view.message('gallery-level', { left: -20, right: -20 });
    view.fire('render-process-gone');
    session.send({ type: 'max-volume' });
    view.fire('dom-ready');
    assert.deepEqual(alerts, []);
    assert.deepEqual(meter, []);
    assert.deepEqual(signals, ['loading', null]);
    assert.deepEqual(view.sent, []);
});

test('an emptied box drops its signal and ignores the old page', () => {
    const { view, session, signals, meter } = setup();
    session.load('https://example.com/a');
    session.load('');
    meter.length = 0;
    view.message('gallery-level', { left: -20, right: -20 });
    assert.deepEqual(signals, ['loading', null]);
    assert.deepEqual(meter, []);
});
