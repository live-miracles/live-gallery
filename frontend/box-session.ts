import type {
    GalleryCommand,
    GuestConfig,
    GuestMessages,
    LevelReading,
    ScreenShareSourceNotice,
} from '../shared/guest-protocol.js';
import type { AlertKind } from './alerts.js';
import { createAudioHealth, type AudioHealth } from './audio-health.js';
import { createVideoHealth, type VideoHealth } from './video-health.js';
import type { BoxSignal } from './wall.js';

// One box's player: its webview, the commands sent to it, and what the app knows about it
// (signal, alerts, meter). Every way a box can restart (new source, reload, source reset,
// removal) clears the same state here, in the same order. DOM-free: the webview and the rest
// of the app come in as parameters, so a test can drive it with fakes.

// The parts of Electron's <webview> the session uses.
export type GuestView = {
    src: string;
    getAttribute(name: 'src'): string | null;
    send(channel: 'gallery-command', command: GalleryCommand): void;
    reloadIgnoringCache(): void;
    addEventListener(type: 'dom-ready' | 'render-process-gone', listener: () => void): void;
    addEventListener(
        type: 'did-fail-load',
        listener: (event: {
            errorCode: number;
            errorDescription: string;
            isMainFrame: boolean;
        }) => void,
    ): void;
    addEventListener(
        type: 'ipc-message',
        listener: (event: { channel: string; args: unknown[] }) => void,
    ): void;
};

// What the guest page asks of the app, beyond health.
export type GuestRequest =
    | { type: 'screen-share-source'; source: ScreenShareSourceNotice }
    | { type: 'screen-share-ended' }
    | { type: 'open-screen-share-picker' }
    | { type: 'escape' };

export type BoxSessionOptions = {
    boxId: string;
    view: GuestView;
    // Read on every page load and on syncConfig.
    config: () => GuestConfig;
    now: () => number;
    signals: {
        set(boxId: string, signal: BoxSignal | null): void;
        onPlayback(boxId: string, playing: boolean): void;
    };
    alerts: {
        set(boxId: string, kind: AlertKind, active: boolean): void;
        clearBox(boxId: string): void;
    };
    meter: { show(reading: LevelReading): void; clear(): void };
    onRequest: (request: GuestRequest) => void;
};

export type BoxSession = {
    // Shows `src`: navigates when it differs from the current page, and with `force` reloads
    // the current page. An empty src leaves the box with no signal.
    load(src: string, force?: boolean): void;
    // Delivered once the page is ready; commands sent before that wait.
    send(command: GalleryCommand): void;
    // Sends the current config. Before the page is ready this does nothing: the page gets
    // the config when it becomes ready.
    syncConfig(): void;
    // Forgets alerts, health history and the meter, as when the source changes inside the
    // page (a screen share stops).
    resetHealth(): void;
    // The box has left the wall: clears everything and ignores the page from now on.
    dispose(): void;
};

// A -3 failure is an aborted load, which happens on every reload or new URL.
const abortedLoadError = -3;

export function createBoxSession(options: BoxSessionOptions): BoxSession {
    const { boxId, view, signals, alerts, meter } = options;
    let ready = false;
    let disposed = false;
    // Whether a page is shown; while not, its messages are not health.
    let loaded = false;
    let pending: GalleryCommand[] = [];
    let audio: AudioHealth = createAudioHealth();
    let video: VideoHealth = createVideoHealth();

    function resetHealth(): void {
        audio = createAudioHealth();
        video = createVideoHealth();
        alerts.clearBox(boxId);
        meter.clear();
    }

    function deliver(command: GalleryCommand): boolean {
        try {
            view.send('gallery-command', command);
            return true;
        } catch (error) {
            ready = false;
            console.warn(`Box ${boxId} is not ready for player command yet:`, error);
            return false;
        }
    }

    function send(command: GalleryCommand): void {
        if (disposed) {
            return;
        }
        if (!ready || !deliver(command)) {
            pending.push(command);
        }
    }

    function syncConfig(): void {
        if (!disposed && ready) {
            deliver({ type: 'configure', ...options.config() });
        }
    }

    function onMessage(channel: string, payload: unknown): void {
        switch (channel as keyof GuestMessages) {
            case 'gallery-level': {
                const reading = payload as GuestMessages['gallery-level'];
                meter.show(reading);
                audio
                    .step(reading, options.now())
                    .forEach(({ kind, active }) => alerts.set(boxId, kind, active));
                return;
            }
            case 'gallery-media': {
                const step = video.step(payload as GuestMessages['gallery-media'], options.now());
                step.changes.forEach(({ kind, active }) => alerts.set(boxId, kind, active));
                if (step.playing !== undefined) {
                    signals.onPlayback(boxId, step.playing);
                }
                return;
            }
            case 'gallery-error':
                console.warn(`Box ${boxId} player error:`, payload);
                return;
            case 'gallery-screen-share-source':
                options.onRequest({
                    type: 'screen-share-source',
                    source: payload as ScreenShareSourceNotice,
                });
                return;
            case 'gallery-screen-share-ended':
                options.onRequest({ type: 'screen-share-ended' });
                return;
            case 'gallery-open-screen-share-picker':
                options.onRequest({ type: 'open-screen-share-picker' });
                return;
            case 'gallery-escape':
                options.onRequest({ type: 'escape' });
                return;
        }
    }

    view.addEventListener('ipc-message', (event) => {
        if (!disposed && loaded) {
            onMessage(event.channel, event.args[0]);
        }
    });
    view.addEventListener('did-fail-load', (event) => {
        if (disposed) {
            return;
        }
        console.warn(`Box ${boxId} failed to load:`, event.errorDescription);
        if (event.isMainFrame && event.errorCode !== abortedLoadError) {
            signals.set(boxId, 'failed');
        }
    });
    view.addEventListener('render-process-gone', () => {
        if (!disposed) {
            signals.set(boxId, 'failed');
        }
    });
    // Every page load, reloads included, gets the queued commands and then the current
    // config, so the config wins over anything older in the queue.
    view.addEventListener('dom-ready', () => {
        if (disposed) {
            return;
        }
        ready = true;
        const queued = pending;
        pending = [];
        queued.forEach(send);
        syncConfig();
    });

    return {
        load(src, force = false) {
            if (disposed) {
                return;
            }
            if (!src) {
                loaded = false;
                resetHealth();
                signals.set(boxId, null);
                return;
            }

            loaded = true;
            if (view.getAttribute('src') === src) {
                if (force) {
                    resetHealth();
                    // The webview takes calls only once its first page is ready. It stays
                    // ready through the reload; the new page gets the config on dom-ready.
                    if (ready) {
                        signals.set(boxId, 'loading');
                        view.reloadIgnoringCache();
                    }
                }
                return;
            }

            ready = false;
            pending = [];
            resetHealth();
            signals.set(boxId, 'loading');
            view.src = src;
        },
        send,
        syncConfig,
        resetHealth() {
            if (!disposed) {
                resetHealth();
            }
        },
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            pending = [];
            alerts.clearBox(boxId);
            meter.clear();
            signals.set(boxId, null);
        },
    };
}
