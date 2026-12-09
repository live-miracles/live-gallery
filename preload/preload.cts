import { contextBridge, ipcRenderer, webUtils } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

contextBridge.exposeInMainWorld('liveGallery', {
    guestPreloadUrl: pathToFileURL(path.join(__dirname, 'guest-preload.cjs')).toString(),
    setUiZoom: (percent: number): Promise<number> =>
        ipcRenderer.invoke('gallery:set-ui-zoom', percent) as Promise<number>,
    getDesktopSources: (): Promise<DesktopSource[]> =>
        ipcRenderer.invoke('gallery:get-desktop-sources') as Promise<DesktopSource[]>,
    selectLocalMediaFile: (): Promise<string | null> =>
        ipcRenderer.invoke('gallery:select-local-media-file') as Promise<string | null>,
    fileUrlForFile: (file: File): string => pathToFileURL(webUtils.getPathForFile(file)).toString(),
    copyText: (text: string): Promise<void> =>
        ipcRenderer.invoke('gallery:copy-text', text) as Promise<void>,
    toggleFullscreen: (): Promise<void> =>
        ipcRenderer.invoke('gallery:toggle-fullscreen') as Promise<void>,
    isFullscreen: (): Promise<boolean> =>
        ipcRenderer.invoke('gallery:is-fullscreen') as Promise<boolean>,
    onFullscreenChange: (callback: (isFullscreen: boolean) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, isFullscreen: boolean): void => {
            callback(isFullscreen);
        };
        ipcRenderer.on('gallery:fullscreen-changed', listener);
        return () => ipcRenderer.removeListener('gallery:fullscreen-changed', listener);
    },
    closeWindow: (): Promise<void> => ipcRenderer.invoke('gallery:close-window') as Promise<void>,
    reload: (): Promise<void> => ipcRenderer.invoke('gallery:reload') as Promise<void>,
    exportPreset: (boxes: PresetBox[]): Promise<boolean> =>
        ipcRenderer.invoke('gallery:export-preset', boxes) as Promise<boolean>,
    importPreset: (): Promise<PresetBox[] | null> =>
        ipcRenderer.invoke('gallery:import-preset') as Promise<PresetBox[] | null>,
    importPresetFromClipboard: (): Promise<PresetBox[] | null> =>
        ipcRenderer.invoke('gallery:import-preset-from-clipboard') as Promise<PresetBox[] | null>,
    listPresets: (): Promise<SavedPreset[]> =>
        ipcRenderer.invoke('gallery:list-presets') as Promise<SavedPreset[]>,
    savePreset: (name: string, boxes: PresetBox[]): Promise<SavedPreset[]> =>
        ipcRenderer.invoke('gallery:save-preset', name, boxes) as Promise<SavedPreset[]>,
    renamePreset: (oldName: string, newName: string): Promise<SavedPreset[]> =>
        ipcRenderer.invoke('gallery:rename-preset', oldName, newName) as Promise<SavedPreset[]>,
    deletePreset: (name: string): Promise<SavedPreset[]> =>
        ipcRenderer.invoke('gallery:delete-preset', name) as Promise<SavedPreset[]>,
    onBoxZoomStep: (callback: (direction: -1 | 0 | 1) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, direction: -1 | 0 | 1): void => {
            callback(direction);
        };
        ipcRenderer.on('gallery:box-zoom-step', listener);
        return () => ipcRenderer.removeListener('gallery:box-zoom-step', listener);
    },
    onUpdateAvailable: (callback: (version: string) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, version: string): void =>
            callback(version);
        ipcRenderer.on('gallery:update-available', listener);
        return () => ipcRenderer.removeListener('gallery:update-available', listener);
    },
    onUpdateProgress: (callback: (progress: number) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, progress: number): void => {
            callback(progress);
        };
        ipcRenderer.on('gallery:update-progress', listener);
        return () => ipcRenderer.removeListener('gallery:update-progress', listener);
    },
    onUpdateReady: (callback: () => void): (() => void) => {
        const listener = (): void => callback();
        ipcRenderer.on('gallery:update-ready', listener);
        return () => ipcRenderer.removeListener('gallery:update-ready', listener);
    },
    onSignInClosed: (callback: () => void): (() => void) => {
        const listener = (): void => callback();
        ipcRenderer.on('gallery:sign-in-closed', listener);
        return () => ipcRenderer.removeListener('gallery:sign-in-closed', listener);
    },
    downloadUpdate: (): void => ipcRenderer.send('gallery:download-update'),
    installUpdate: (): void => ipcRenderer.send('gallery:install-update'),
});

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
