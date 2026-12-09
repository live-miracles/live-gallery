// The messages between the app page and the guest preload that runs in every box's webview
// (preload/guest-preload.cts). Types only: both sides compile them, and a message that does
// not match fails the build instead of being dropped at run time.

export type DesktopSource = {
    id: string;
    name: string;
    displayId: string;
    thumbnail: string;
};

// What the guest needs from the app's settings. The app sends it whole on every page load and
// whenever one of these changes; nothing reaches the guest through the player URL.
export type GuestConfig = {
    muted: boolean;
    levels: boolean;
    phaseMetrics: boolean;
    monoOutput: boolean;
    autoLive: boolean;
};

// App page to guest, on the 'gallery-command' channel.
export type GalleryCommand =
    | ({ type: 'configure' } & GuestConfig)
    | { type: 'lowest-quality' }
    | { type: 'max-volume' }
    | { type: 'start-screen-share'; source: DesktopSource }
    | { type: 'reset-screen-share' };

export type PhaseMetrics = { correlation: number; monoLossDb: number };

// A meter reading, every 100 ms, as sample peaks in dBFS. Phase is read less often:
// - phase left out: not read on this tick;
// - phase null: phase metrics are off, or there is no stereo signal to compare.
export type LevelReading = {
    left: number;
    right: number;
    phase?: PhaseMetrics | null;
};

// The playback state of the element the box's health checks follow, every 500 ms.
// `media` changes when the checks move to another element (a player that rebuilt itself);
// `playingEvents` counts that element's 'playing' events.
export type MediaSample = {
    media: number;
    playingEvents: number;
    paused: boolean;
    ended: boolean;
    buffering: boolean;
    currentTime: number;
};

export type ScreenShareSourceNotice = { id: string; name: string; displayId: string };

// Guest to app page, with ipcRenderer.sendToHost: channel → payload.
export type GuestMessages = {
    'gallery-level': LevelReading;
    'gallery-media': MediaSample;
    'gallery-error': { message: string };
    'gallery-screen-share-source': ScreenShareSourceNotice;
    'gallery-screen-share-ended': void;
    'gallery-open-screen-share-picker': void;
    'gallery-escape': void;
};

export type GuestChannel = keyof GuestMessages;
