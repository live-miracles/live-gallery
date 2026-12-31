import type { AlertKind } from "./alerts.js";

// The switch in Settings that turns each alert on or off. The switch's element id is
// `alert-<kind>`, so adding an alert needs only its kind here, its detector and its row.
export const alertSettingKeys = {
  "video-buffering": "alertVideoBuffering",
  "video-repeated-buffering": "alertVideoRepeatedBuffering",
  "video-frozen": "alertVideoFrozen",
  "audio-silent": "alertAudioSilent",
  "audio-dropouts": "alertAudioDropouts",
  "audio-clipping": "alertAudioClipping",
  "audio-channel-missing": "alertAudioChannelMissing",
  "audio-imbalance": "alertAudioImbalance",
  "audio-phase-mismatch": "alertAudioPhaseMismatch",
} as const satisfies Record<AlertKind, string>;

type AlertSettingKey = (typeof alertSettingKeys)[AlertKind];

export const alertKinds = Object.keys(alertSettingKeys) as AlertKind[];

const accentThemes = ["neutral", "indigo", "wisteria"] as const;
export type AccentTheme = (typeof accentThemes)[number];

export type GallerySettings = {
  audioLevels: boolean;
  monoOutput: boolean;
  boxZoom: number;
  fitLayout: boolean;
  uiZoom: number;
  accentTheme: AccentTheme;
  muteRotation: boolean;
  rotationBoxes: string;
  rotationTime: number;
  autoLive: boolean;
  jwServerHost: string;
  alertSound: boolean;
  alertVolume: number;
} & Record<AlertSettingKey, boolean>;

export const minBoxZoomPercent = 50;
export const maxBoxZoomPercent = 1000;
export const uiZoomOptions = [75, 90, 100, 110, 125, 150, 175, 200];
const maxAlertVolume = 500;

export function defaultSettings(): GallerySettings {
  return {
    audioLevels: true,
    monoOutput: false,
    boxZoom: 100,
    fitLayout: true,
    uiZoom: 100,
    accentTheme: "neutral",
    muteRotation: false,
    rotationBoxes: "",
    rotationTime: 5,
    autoLive: true,
    jwServerHost: "https://your.website.com/Player/Index/",
    alertSound: true,
    alertVolume: 100,
    ...(Object.fromEntries(
      alertKinds.map((kind) => [alertSettingKeys[kind], true]),
    ) as Record<AlertSettingKey, boolean>),
  };
}

// Settings as saved (by any earlier version, or edited by hand): each field of the right
// type is kept and brought into range, anything else falls back to its default.
export function readSettings(stored: unknown): GallerySettings {
  const settings = defaultSettings();
  if (!isRecord(stored)) {
    return settings;
  }

  const flags: (keyof GallerySettings)[] = [
    "monoOutput",
    "fitLayout",
    "muteRotation",
    "autoLive",
    "alertSound",
    ...alertKinds.map((kind) => alertSettingKeys[kind]),
  ];
  for (const key of flags) {
    if (typeof stored[key] === "boolean") {
      (settings[key] as boolean) = stored[key];
    }
  }

  if (typeof stored.rotationBoxes === "string")
    settings.rotationBoxes = stored.rotationBoxes;
  if (typeof stored.jwServerHost === "string")
    settings.jwServerHost = stored.jwServerHost;
  if (isFiniteNumber(stored.rotationTime)) {
    settings.rotationTime = Math.max(1, stored.rotationTime);
  }
  if (isFiniteNumber(stored.boxZoom))
    settings.boxZoom = clampBoxZoom(stored.boxZoom);
  if (isFiniteNumber(stored.alertVolume)) {
    settings.alertVolume = clampAlertVolume(stored.alertVolume);
  }
  if (isFiniteNumber(stored.uiZoom) && uiZoomOptions.includes(stored.uiZoom)) {
    settings.uiZoom = stored.uiZoom;
  }
  settings.accentTheme = readAccentTheme(stored.accentTheme);
  return settings;
}

export function readAccentTheme(value: unknown): AccentTheme {
  return accentThemes.find((theme) => theme === value) ?? "neutral";
}

export function isAlertEnabled(
  settings: GallerySettings,
  kind: AlertKind,
): boolean {
  return settings[alertSettingKeys[kind]];
}

export function clampBoxZoom(percent: number): number {
  if (!Number.isFinite(percent)) {
    return 100;
  }
  return Math.max(
    minBoxZoomPercent,
    Math.min(maxBoxZoomPercent, Math.round(percent)),
  );
}

export function clampAlertVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 100;
  }
  return Math.max(0, Math.min(maxAlertVolume, Math.round(value)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
