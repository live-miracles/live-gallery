export {};

declare global {
    type PresetBox = {
        name: string;
        type: string;
        value: string;
    };

    type SavedPreset = {
        name: string;
        boxes: PresetBox[];
    };

    type DesktopSource = {
        id: string;
        name: string;
        displayId: string;
        thumbnail: string;
    };

    interface Window {
        liveGallery: {
            guestPreloadUrl: string;
            setUiZoom: (percent: number) => Promise<number>;
            getDesktopSources: () => Promise<DesktopSource[]>;
            selectLocalMediaFile: () => Promise<string | null>;
            fileUrlForFile: (file: File) => string;
            copyText: (text: string) => Promise<void>;
            toggleFullscreen: () => Promise<void>;
            isFullscreen: () => Promise<boolean>;
            onFullscreenChange: (callback: (isFullscreen: boolean) => void) => () => void;
            closeWindow: () => Promise<void>;
            reload: () => Promise<void>;
            exportPreset: (boxes: PresetBox[]) => Promise<boolean>;
            importPreset: () => Promise<PresetBox[] | null>;
            importPresetFromClipboard: () => Promise<PresetBox[] | null>;
            listPresets: () => Promise<SavedPreset[]>;
            savePreset: (name: string, boxes: PresetBox[]) => Promise<SavedPreset[]>;
            renamePreset: (oldName: string, newName: string) => Promise<SavedPreset[]>;
            deletePreset: (name: string) => Promise<SavedPreset[]>;
            onBoxZoomStep: (callback: (direction: -1 | 0 | 1) => void) => () => void;
            onUpdateAvailable: (callback: (version: string) => void) => () => void;
            onUpdateProgress: (callback: (progress: number) => void) => () => void;
            onUpdateReady: (callback: () => void) => () => void;
            onSignInClosed: (callback: () => void) => () => void;
            downloadUpdate: () => void;
            installUpdate: () => void;
        };
        liveGalleryGuest: {
            getDesktopSources: () => Promise<DesktopSource[]>;
            connectScreenShareAudio: () => void;
            rememberScreenShareSource: (source: DesktopSource) => void;
            notifyScreenShareEnded: () => void;
            openScreenSharePicker: () => void;
        };
    }
}
