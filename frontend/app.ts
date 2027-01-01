import {
  BoxType,
  GalleryBox,
  deserializeBoxes,
  readBoxes,
  detectSource,
  extractYouTubeId,
  getPlayerUrl,
  getSourceUrl,
  makeBox,
} from "./utils.js";
import type { GalleryCommand, LevelReading } from "../shared/guest-protocol.js";
import { createAlertController, type AlertKind } from "./alerts.js";
import { audioClippingDb } from "./audio-health.js";
import {
  createBoxSession,
  type BoxSession,
  type GuestRequest,
} from "./box-session.js";
import { boxBaseWidth, boxMargin, computeFitLayout } from "./fit-layout.js";
import { fillIcons, icon, type IconName } from "./icons.js";
import { computeMainBoxLayout } from "./main-box-layout.js";
import { createPresetController } from "./presets.js";
import {
  type AccentTheme,
  alertKinds,
  alertSettingKeys,
  clampAlertVolume,
  clampBoxZoom,
  defaultSettings,
  maxBoxZoomPercent,
  minBoxZoomPercent,
  readAccentTheme,
  readSettings,
} from "./settings.js";
import {
  createSignalTracker,
  getRotationSyntaxError,
  heardAfterClick,
  selectRotationBoxes,
  summarizeWall,
  type BoxSignal,
  type StatusGroup,
} from "./wall.js";
import {
  type Peak,
  meterFloorDb,
  meterPosition,
  meterRanges,
  nextPeak,
} from "./meter.js";

const DOCS_URL = "https://live-miracles.github.io/projects/live-gallery/docs/";
const TOOLBAR_LINGER_MS = 2000;

fillIcons(document);

type ScreenShareValue = {
  micDeviceId: string;
  sourceId: string;
  sourceName: string;
  displayId: string;
};

type BoxElements = {
  root: HTMLElement;
  title: HTMLElement;
  state: HTMLElement;
  headerName: HTMLElement;
  number: HTMLElement;
  form: HTMLFormElement;
  viewport: HTMLElement;
  emptyState: HTMLElement;
  webview: Electron.WebviewTag;
  canvas: HTMLCanvasElement;
  listenButton: HTMLButtonElement;
  mainButton: HTMLButtonElement;
  alertOverlay: HTMLElement;
  session: BoxSession;
};

type DebugWindow = Window & {
  liveGalleryDebug?: {
    audioLevels?: Record<string, LevelReading & { receivedAt: number }>;
  };
};

const boxes: GalleryBox[] = [];
const elements = new Map<string, BoxElements>();
let mics: MediaDeviceInfo[] = [];
let rotationTimer = 0;
let clipboardToastTimer = 0;
let draggedId = "";
let micsPromise: Promise<void> | null = null;
let alertVolumeCloseTimer = 0;
let alertVolumeReturningFocus = false;
const meterClipHoldUntil = new Map<string, { left: number; right: number }>();
type MeterState = {
  canvas: HTMLCanvasElement;
  latest: { left: number; right: number };
  shown: { left: number; right: number };
  peak: { left: Peak; right: Peak };
  dirty: boolean;
};
const meterStates = new Map<string, MeterState>();
let meterFrame = 0;
let lastMeterFrameAt = 0;
// Left and right are two bars at the edges of the 10px strip, with a gap between them.
const meterBarWidth = 4;
// Meters jump up instantly and fall back at this rate, like a broadcast peak meter.
const meterReleaseDbPerSecond = 20;
// One shared redraw loop for all boxes, capped at ~30 fps.
const meterFrameMs = 33;

const gallery = mustGet<HTMLElement>("gallery");
const wallEmpty = mustGet<HTMLElement>("wall-empty");
const rotateMenu = mustGet<HTMLElement>("rotate-menu");
const rotateToggleButton = mustGet<HTMLButtonElement>("rotate-toggle");
const rotationBoxesInput = mustGet<HTMLInputElement>("rotation-boxes");
const rotationTimeInput = mustGet<HTMLInputElement>("rotation-time");
const autoLiveInput = mustGet<HTMLInputElement>("auto-live");
const maxVolumeButton = mustGet<HTMLButtonElement>("max-volume");
const alertSoundButton = mustGet<HTMLButtonElement>("alert-sound");
const alertVolumeInput = mustGet<HTMLInputElement>("alert-volume");
const alertVolumeValue = mustGet<HTMLElement>("alert-volume-value");
const alertVolumePopover = mustGet<HTMLElement>("alert-volume-popover");
const alertSoundControl = mustGet<HTMLElement>("alert-sound-control");
const audioOutputButton = mustGet<HTMLButtonElement>("audio-output");
const alertInputs = alertKinds.map((kind) => ({
  key: alertSettingKeys[kind],
  input: mustGet<HTMLInputElement>(`alert-${kind}`),
}));
const presetMenu = mustGet<HTMLDetailsElement>("preset-menu");
const presetLabel = mustGet<HTMLElement>("preset-label");
const savedPresetList = mustGet<HTMLElement>("saved-preset-list");
const newPresetButton = mustGet<HTMLButtonElement>("new-preset");
const exportPresetButton = mustGet<HTMLButtonElement>("export-preset");
const copyPresetButton = mustGet<HTMLButtonElement>("copy-preset");
const importPresetButton = mustGet<HTMLButtonElement>("import-preset");
const importPresetClipboardButton = mustGet<HTMLButtonElement>(
  "import-preset-clipboard",
);
const savePresetButton = mustGet<HTMLButtonElement>("save-preset");
const alertsButton = mustGet<HTMLButtonElement>("alerts-button");
const alertsCount = mustGet<HTMLElement>("alerts-count");
const fullscreenButton = mustGet<HTMLButtonElement>("toggle-fullscreen");
const refreshPageButton = mustGet<HTMLButtonElement>("refresh-page");
const closeAppButton = mustGet<HTMLButtonElement>("close-app");
const zoomOutButton = mustGet<HTMLButtonElement>("zoom-out");
const zoomInButton = mustGet<HTMLButtonElement>("zoom-in");
const zoomStatusButton = mustGet<HTMLButtonElement>("zoom-status");
const fitToggleButton = mustGet<HTMLButtonElement>("fit-toggle");
const statusBar = mustGet<HTMLElement>("status-bar");
const updateToast = mustGet<HTMLElement>("update-toast");
const updateText = mustGet<HTMLElement>("update-text");
const updateProgress = mustGet<HTMLProgressElement>("update-progress");
const updateDismissButton = mustGet<HTMLButtonElement>("update-dismiss-btn");
const updateDownloadButton = mustGet<HTMLButtonElement>("update-download-btn");
const updateRestartButton = mustGet<HTMLButtonElement>("update-restart-btn");
const clipboardToast = mustGet<HTMLElement>("clipboard-toast");
const clipboardToastIcon = mustGet<HTMLElement>("clipboard-toast-icon");
const clipboardToastText = mustGet<HTMLElement>("clipboard-toast-text");
const clipboardToastAction = mustGet<HTMLButtonElement>(
  "clipboard-toast-action",
);
let toastAction: { label: string; run: () => void } | null = null;
const presetNameDialog = mustGet<HTMLDialogElement>("preset-name-dialog");
const presetNameTitle = mustGet<HTMLElement>("preset-name-title");
const presetNameInput = mustGet<HTMLInputElement>("preset-name-input");
const alertsDialog = mustGet<HTMLDialogElement>("alerts-dialog");
const alertsList = mustGet<HTMLElement>("alerts-list");
const alertsAckAllButton = mustGet<HTMLButtonElement>("alerts-ack-all");
let alertsListTimer = 0;
const settingsDialog = mustGet<HTMLDialogElement>("settings-dialog");
const settingsForm = mustGet<HTMLFormElement>("settings-form");
const settingsTabs = Array.from(
  settingsDialog.querySelectorAll<HTMLButtonElement>(
    ".settings-tab[data-panel]",
  ),
);
const jwServerHostInput = mustGet<HTMLInputElement>("jw-server-host");
const uiZoomInput = mustGet<HTMLSelectElement>("ui-zoom");
const accentThemeInput = mustGet<HTMLSelectElement>("accent-theme");

const settings = defaultSettings();

// Zoom steps: 5% below 100%, then a tenth of each hundred (10% from 100%, 20% from
// 200%, 30% from 300%, ...), always landing exactly on every hundred.
const boxZoomStops = (() => {
  const stops: number[] = [];
  for (let value = minBoxZoomPercent; value < 100; value += 5) {
    stops.push(value);
  }
  for (let band = 100; band < maxBoxZoomPercent; band += 100) {
    for (let value = band; value < band + 100; value += band / 10) {
      stops.push(value);
    }
  }
  stops.push(maxBoxZoomPercent);
  return stops;
})();

const boxSignalLabels: Record<BoxSignal, string> = {
  loading: "Starting…",
  playing: "",
  "not-playing": "Not playing",
  "no-video": "No video",
  failed: "Load failed",
};

// How long a box may stay 'Starting…' before it is shown as not playing.
const signalTracker = createSignalTracker({
  startTimeoutMs: 20000,
  schedule: (run, ms) => window.setTimeout(run, ms),
  cancel: (handle) => window.clearTimeout(handle),
  onChange: applyBoxSignal,
});

// The header summarizes the wall: how many boxes are live and how many have each kind of
// problem. Each problem chip jumps to the boxes it counts, one per click.
type StatusKey = StatusGroup | "failed" | "not-playing" | "loading";

const statusGroupLabels: Record<StatusGroup, string> = {
  frozen: "frozen",
  buffering: "buffering",
  silent: "silent",
  audio: "audio issue",
};

let activeBoxAlerts: { boxId: string; kind: AlertKind }[] = [];
const statusJumpIndex = new Map<StatusKey, number>();

const alertController = createAlertController({
  settings,
  boxes,
  elements,
  alertsButton,
  alertsCount,
  alertsList,
  alertsAckAllButton,
  getBoxTitle,
  onShowBox: (boxId) => showBox(boxId),
  onChange: (alerts) => {
    activeBoxAlerts = alerts;
    updateStatusBar();
  },
});

const presetController = createPresetController({
  boxes,
  presetMenu,
  presetLabel,
  savedPresetList,
  presetNameDialog,
  presetNameTitle,
  presetNameInput,
  confirmDialog: mustGet<HTMLDialogElement>("confirm-dialog"),
  confirmTitle: mustGet<HTMLElement>("confirm-title"),
  confirmMessage: mustGet<HTMLElement>("confirm-message"),
  confirmCancelButton: mustGet<HTMLButtonElement>("confirm-cancel"),
  confirmOkButton: mustGet<HTMLButtonElement>("confirm-ok"),
  newPresetButton,
  exportPresetButton,
  copyPresetButton,
  importPresetButton,
  importPresetClipboardButton,
  savePresetButton,
  render,
  showToast,
});

// A string read from saved JSON: strings and numbers as text, anything else the fallback.
function textOf(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "number" ? String(value) : fallback;
}

// A form field's text; a file field (none exist) reads as the fallback.
function formText(data: FormData, name: string, fallback = ""): string {
  const value = data.get(name);
  return typeof value === "string" ? value : fallback;
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- callers name the element type they expect
function mustGet<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing #${id}`);
  }
  return element as T;
}

function updateStatusBar(): void {
  const { live, empty, failed, notPlaying, loading, alerts } = summarizeWall(
    boxes.map((box) => ({
      id: box.id,
      configured: Boolean(getPlayerUrl(box, settings)),
    })),
    (boxId) => signalTracker.get(boxId),
    activeBoxAlerts,
  );

  const chips: HTMLElement[] = [];
  if (live > 0) {
    chips.push(makeStatusChip(`${live} live`, "ok"));
  }
  if (failed.length > 0) {
    chips.push(
      makeStatusChip(`${failed.length} failed`, "danger", () =>
        jumpToStatusGroup("failed", failed),
      ),
    );
  }
  (Object.keys(statusGroupLabels) as StatusGroup[]).forEach((group) => {
    const ids = alerts.get(group);
    if (ids?.length) {
      chips.push(
        makeStatusChip(
          `${ids.length} ${statusGroupLabels[group]}`,
          "danger",
          () => jumpToStatusGroup(group, ids),
        ),
      );
    }
  });
  if (notPlaying.length > 0) {
    chips.push(
      makeStatusChip(`${notPlaying.length} not playing`, "warn", () =>
        jumpToStatusGroup("not-playing", notPlaying),
      ),
    );
  }
  if (loading.length > 0) {
    chips.push(makeStatusChip(`${loading.length} starting`, "idle"));
  }
  if (empty > 0) {
    chips.push(makeStatusChip(`${empty} empty`, "idle"));
  }
  statusBar.replaceChildren(...chips);
}

function applyBoxSignal(boxId: string, signal: BoxSignal | null): void {
  const entry = elements.get(boxId);
  if (entry) {
    entry.root.dataset.signal = signal ?? "empty";
    entry.state.textContent = signal ? boxSignalLabels[signal] : "";
    syncBoxLabel(boxId);
  }
  updateStatusBar();
}

function makeStatusChip(
  label: string,
  tone: "ok" | "warn" | "danger" | "idle",
  onClick?: () => void,
): HTMLElement {
  const chip = document.createElement(onClick ? "button" : "span");
  chip.className = `status-chip status-${tone}`;
  chip.innerHTML = `<span class="status-dot"></span>${escapeHtml(label)}`;
  if (onClick) {
    chip.setAttribute("type", "button");
    chip.title = "Show the next box with this problem";
    chip.addEventListener("click", onClick);
  }
  return chip;
}

function jumpToStatusGroup(group: StatusKey, ids: string[]): void {
  const index = (statusJumpIndex.get(group) ?? -1) + 1;
  statusJumpIndex.set(group, index % ids.length);
  showBox(ids[index % ids.length]);
}

// Brings a box into view, collapsing an expanded one first, and pings it.
function showBox(boxId: string): void {
  const root = elements.get(boxId)?.root;
  if (!root) {
    return;
  }

  if (!root.classList.contains("box-expanded")) {
    closeExpandedBox();
  }
  root.scrollIntoView({ behavior: "smooth", block: "center" });
  root.classList.remove("box-ping");
  void root.offsetWidth;
  root.classList.add("box-ping");
  window.setTimeout(() => root.classList.remove("box-ping"), 1400);
}

// The ::-webkit-scrollbar width in input.css.
const scrollbarWidth = 10;

// Sizes and places every box: the even wall, or the main box with the others around it.
// Only styles change, since moving a player in the page would reload its stream.
function layOutWall(): void {
  const mainBox = boxes.length > 1 ? boxes.find((box) => box.main) : undefined;
  let scale = settings.boxZoom / 100;
  // The toolbar overlays the wall; main has 6px padding above and below.
  const availableHeight = window.innerHeight - 12;
  // Leave room for the scrollbar even while it is hidden, so it appearing never
  // narrows the row enough to wrap a box.
  const shownScrollbar =
    window.innerWidth - document.documentElement.clientWidth;
  const availableWidth =
    gallery.clientWidth - Math.max(0, scrollbarWidth - shownScrollbar);
  let mainScale = scale;
  if (availableWidth > 0 && availableHeight > 0) {
    if (mainBox) {
      const layout = computeMainBoxLayout(
        boxes.length - 1,
        availableWidth,
        availableHeight,
        settings.fitLayout ? undefined : scale * boxBaseWidth,
      );
      scale = layout.boxWidth / boxBaseWidth;
      mainScale = layout.mainBoxWidth / boxBaseWidth;
      const { style } = gallery;
      style.setProperty("--columns", String(layout.columns));
      style.setProperty("--column-width", `${layout.boxWidth + boxMargin}px`);
      style.setProperty("--row-height", `${layout.rowHeight}px`);
      style.setProperty("--main-span", String(layout.mainSpan));
    } else if (settings.fitLayout) {
      const { boxWidth } = computeFitLayout(
        boxes.length,
        availableWidth,
        availableHeight,
      );
      scale = boxWidth / boxBaseWidth;
    }
    if (settings.fitLayout) {
      settings.boxZoom = clampBoxZoom(scale * 100);
    }
  }
  gallery.classList.toggle("has-main-box", Boolean(mainBox));
  boxes.forEach((box) => {
    const entry = elements.get(box.id);
    if (!entry) {
      return;
    }
    const isMain = box === mainBox;
    entry.root.classList.toggle("box-main", isMain);
    if (isMain) {
      entry.root.style.setProperty("--box-scale", String(mainScale));
    } else {
      entry.root.style.removeProperty("--box-scale");
    }
    syncMainButton(entry.mainButton, isMain);
  });
  fitToggleButton.classList.toggle("is-on", settings.fitLayout);
  fitToggleButton.classList.toggle("btn-muted", !settings.fitLayout);
  document.documentElement.style.setProperty("--box-scale", String(scale));
  zoomStatusButton.textContent = `${settings.boxZoom}%`;
  zoomOutButton.disabled = settings.boxZoom <= minBoxZoomPercent;
  zoomInButton.disabled = settings.boxZoom >= maxBoxZoomPercent;
}

// The interface size changes the window's usable size, so fit mode has to measure again
// once it has applied rather than trust the size it saw before.
function applyUiZoom(): void {
  window.liveGallery
    .setUiZoom(settings.uiZoom)
    .then(() => layOutWall())
    .catch((error: unknown) => {
      console.error("Could not set interface size:", error);
    });
}

// The colours are in input.css, keyed by this attribute.
function showAccentTheme(theme: AccentTheme): void {
  document.documentElement.dataset.accent = theme;
}

// Choosing a size by hand leaves fit mode, starting from the size fit had chosen.
function setBoxZoom(percent: number): void {
  const nextZoom = clampBoxZoom(percent);
  const wasFit = settings.fitLayout;
  settings.fitLayout = false;
  if (nextZoom === settings.boxZoom && !wasFit) {
    return;
  }

  settings.boxZoom = nextZoom;
  layOutWall();
  saveState();
}

const boxTypeLabels: Record<BoxType, string> = {
  YT: "YouTube",
  JW: "JW Player",
  VC: "VdoCipher",
  SS: "Screen Share",
  CU: "Custom URL",
  LF: "Local File",
};

const boxTypeIcons: Record<BoxType, IconName> = {
  YT: "youtube",
  JW: "jw",
  VC: "shield-play",
  SS: "screen-share",
  CU: "globe",
  LF: "file-play",
};

const boxValuePlaceholders: Partial<Record<BoxType, string>> = {
  YT: "Link or video ID",
  JW: "Link or ID",
  VC: "Link or live ID",
  CU: "Web page or .m3u8 URL",
};

function getBoxTitle(box: GalleryBox): string {
  if (!box.value.trim() && box.type !== "SS") {
    return box.name || "Empty";
  }

  return box.name || boxTypeLabels[box.type];
}

// Screen readers hear each box as a named group, so its buttons need no box name of their
// own.
function syncBoxLabel(boxId: string): void {
  const box = boxes.find((item) => item.id === boxId);
  const entry = elements.get(boxId);
  if (!box || !entry) {
    return;
  }

  const signal = signalTracker.get(boxId);
  const parts = [`Box ${boxes.indexOf(box) + 1}: ${getBoxTitle(box)}`];
  if (signal && signal !== "playing") {
    parts.push(boxSignalLabels[signal]);
  }
  if (box.main) {
    parts.push("main box");
  }
  if (!box.muted) {
    parts.push("listening");
  }
  entry.root.setAttribute("aria-label", parts.join(", "));
}

const isMac = navigator.platform.includes("Mac");
const pasteShortcut = isMac ? "⌘V" : "Ctrl+V";
const modifierKey = isMac ? "Cmd" : "Ctrl";

function isEmptyBox(box: GalleryBox): boolean {
  return !getPlayerUrl(box, settings);
}

function setBoxSource(box: GalleryBox, type: BoxType, value: string): void {
  const entry = elements.get(box.id);
  if (!entry) {
    return;
  }

  box.type = type;
  box.value = type === "YT" ? extractYouTubeId(value) : value;
  syncBoxControls(entry, box, false);
  loadWebview(box);
  saveState();
  restartRotation();
}

// Fills empty boxes first, then adds new ones. A source dropped on a particular empty box
// goes there.
function addSources(
  sources: { type: BoxType; value: string }[],
  preferredBoxId?: string,
): void {
  sources.forEach((source, index) => {
    const preferred =
      index === 0 ? boxes.find((box) => box.id === preferredBoxId) : undefined;
    let box =
      preferred && isEmptyBox(preferred)
        ? preferred
        : boxes.find((item) => isEmptyBox(item));
    if (!box) {
      box = makeBox();
      boxes.push(box);
      renderBox(box, boxes.length - 1);
    }
    setBoxSource(box, source.type, source.value);
  });
  syncListenButtons();
  showToast(
    sources.length === 1 ? "Source added" : `${sources.length} sources added`,
  );
}

function addSourcesFromText(text: string, preferredBoxId?: string): void {
  const sources = text
    .split(/\r?\n/)
    .map((line) => detectSource(line, settings.jwServerHost))
    .filter((source): source is NonNullable<typeof source> => source !== null);
  if (sources.length === 0) {
    showToast("That is not a link a box can play", "error");
    return;
  }

  addSources(sources, preferredBoxId);
}

function initSourceDropAndPaste(): void {
  document.addEventListener("paste", (event) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.closest("input, textarea, select, [contenteditable]") ||
        target.closest("dialog[open]"))
    ) {
      return;
    }

    const text = event.clipboardData?.getData("text");
    if (!text) {
      return;
    }

    event.preventDefault();
    addSourcesFromText(text);
  });

  document.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) {
      event.preventDefault();
    }
  });
  document.addEventListener("drop", (event) => {
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) {
      return;
    }

    event.preventDefault();
    const boxId = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "article",
    )?.dataset.id;
    addSources(
      files.map((file) => ({
        type: "LF" as const,
        value: window.liveGallery.fileUrlForFile(file),
      })),
      boxId,
    );
  });
}

// With no boxes the wall shows the same ways to start as an empty box, in the middle of the
// window. Each button adds the box itself. The toolbar stays shown too, since there is no
// stream for it to cover.
function syncWallEmpty(): void {
  const isEmpty = boxes.length === 0;
  wallEmpty.classList.toggle("hidden", !isEmpty);
  wallEmpty.classList.toggle("grid", isEmpty);
  document.documentElement.classList.toggle("is-wall-empty", isEmpty);
}

function initWallEmpty(): void {
  mustGet<HTMLElement>("wall-empty-hint").textContent =
    `Paste a YouTube, HLS or web link with ${pasteShortcut}, or drop a file anywhere.`;
  mustGet<HTMLButtonElement>("wall-empty-paste").addEventListener(
    "click",
    () => {
      navigator.clipboard
        .readText()
        .then((text) => addSourcesFromText(text))
        .catch(() => showToast(`Press ${pasteShortcut} to paste`, "primary"));
    },
  );
  mustGet<HTMLButtonElement>("wall-empty-file").addEventListener(
    "click",
    () => {
      window.liveGallery
        .selectLocalMediaFile()
        .then((fileUrl) => {
          if (fileUrl) {
            addSources([{ type: "LF", value: fileUrl }]);
          }
        })
        .catch(console.error);
    },
  );
  mustGet<HTMLButtonElement>("wall-empty-screen").addEventListener(
    "click",
    () => {
      setBoxSource(addBox(), "SS", "");
    },
  );
  mustGet<HTMLButtonElement>("wall-empty-other").addEventListener(
    "click",
    addBoxWithForm,
  );
}

function initZoomControls(): void {
  // A box's sign-in link opens an app window sharing the boxes' session; reload the
  // YouTube boxes when it closes so private videos pick up the sign-in.
  window.liveGallery.onSignInClosed(() => {
    boxes
      .filter((box) => box.type === "YT")
      .forEach((box) => loadWebview(box, true));
  });

  window.liveGallery.onBoxZoomStep((direction) => {
    if (direction === 0) {
      setBoxZoom(100);
    } else {
      changeBoxZoomStep(direction);
    }
  });

  zoomOutButton.addEventListener("click", () => changeBoxZoomStep(-1));
  zoomInButton.addEventListener("click", () => changeBoxZoomStep(1));
  zoomStatusButton.addEventListener("click", () => setBoxZoom(100));
  fitToggleButton.addEventListener("click", () => {
    settings.fitLayout = !settings.fitLayout;
    layOutWall();
    saveState();
  });

  let fitFrame = 0;
  const refit = (): void => {
    if (fitFrame) {
      return;
    }

    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      layOutWall();
    });
  };
  window.addEventListener("resize", refit);
  // Adding or removing boxes re-fits at once rather than on the next frame, which a hidden
  // window never draws.
  let boxesChanged = false;
  new MutationObserver(() => {
    updateStatusBar();
    syncWallEmpty();
    if (boxesChanged) {
      return;
    }

    boxesChanged = true;
    queueMicrotask(() => {
      boxesChanged = false;
      layOutWall();
    });
  }).observe(gallery, { childList: true });
}

function changeBoxZoomStep(direction: -1 | 1): void {
  const current = settings.boxZoom;
  const nextZoom =
    direction > 0
      ? boxZoomStops.find((stop) => stop > current)
      : boxZoomStops.filter((stop) => stop < current).pop();
  if (nextZoom !== undefined) {
    setBoxZoom(nextZoom);
  }
}

function initWindowControls(): void {
  fullscreenButton.addEventListener("click", () => {
    window.liveGallery.toggleFullscreen().catch(console.error);
  });
  refreshPageButton.addEventListener("click", () => {
    window.liveGallery.reload().catch(console.error);
  });
  // Full screen has no title bar, so the toolbar offers the close button there.
  closeAppButton.addEventListener("click", () => {
    window.liveGallery.closeWindow().catch(console.error);
  });
  const showCloseButton = (isFullscreen: boolean): void => {
    closeAppButton.classList.toggle("hidden", !isFullscreen);
  };
  window.liveGallery.onFullscreenChange(showCloseButton);
  window.liveGallery.isFullscreen().then(showCloseButton).catch(console.error);
}

function initPresetMenuControls(): void {
  document.addEventListener("pointerdown", (event) => {
    if (!presetMenu.open || !(event.target instanceof Node)) {
      return;
    }

    if (!presetMenu.contains(event.target)) {
      presetMenu.open = false;
    }
  });

  document.addEventListener("focusin", (event) => {
    if (!presetMenu.open || !(event.target instanceof Node)) {
      return;
    }

    if (!presetMenu.contains(event.target)) {
      presetMenu.open = false;
    }
  });
}

// Hover shortcuts keep native click, touch and keyboard menu controls available.
function initHoverMenus(): void {
  const menus = ["rotate", "youtube"].map((name) => {
    const button =
      name === "rotate"
        ? rotateToggleButton
        : mustGet<HTMLElement>(`${name}-menu-button`);
    const panel = mustGet<HTMLElement>(`${name}-menu`);
    return {
      button,
      panel,
      canOpen: () => name !== "rotate" || settings.muteRotation,
      isOpen: () => panel.matches(":popover-open"),
      open: () => panel.showPopover(),
      close: () => panel.hidePopover(),
    };
  });
  menus.push({
    canOpen: () => true,
    button: presetMenu.querySelector<HTMLElement>("summary")!,
    panel: presetMenu.querySelector<HTMLElement>(".menu")!,
    isOpen: () => presetMenu.open,
    open: () => {
      presetMenu.open = true;
    },
    close: () => {
      presetMenu.open = false;
    },
  });

  menus.forEach((menu) => {
    let closeTimer = 0;
    let openedByHover = false;
    const cancelClose = (): void => {
      window.clearTimeout(closeTimer);
    };
    const closeSoon = (): void => {
      cancelClose();
      // Leave time to cross the gap between the button and its panel.
      closeTimer = window.setTimeout(() => {
        if (
          !menu.button.matches(":hover") &&
          !menu.panel.matches(":hover") &&
          !menu.panel.contains(document.activeElement) &&
          !menu.button.matches(":focus-visible")
        ) {
          menu.close();
          openedByHover = false;
        }
      }, 250);
    };
    menu.button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || !menu.canOpen()) return;
      cancelClose();
      if (!menu.isOpen()) {
        menus.forEach((other) => {
          if (other !== menu) other.close();
        });
        menu.open();
        openedByHover = true;
      }
    });
    menu.button.addEventListener("click", (event) => {
      // A click after hover keeps the newly opened panel available.
      if (
        menu.button !== rotateToggleButton &&
        openedByHover &&
        menu.isOpen() &&
        event.detail > 0
      )
        event.preventDefault();
      openedByHover = false;
    });
    menu.button.addEventListener("pointerleave", closeSoon);
    menu.button.addEventListener("focusout", closeSoon);
    menu.panel.addEventListener("pointerenter", cancelClose);
    menu.panel.addEventListener("pointerleave", closeSoon);
    menu.panel.addEventListener("focusout", closeSoon);
    menu.panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        menu.close();
        menu.button.focus();
        event.preventDefault();
        event.stopPropagation();
      }
    });
  });
}

function initUpdateControls(): void {
  let updateVersion = "";

  window.liveGallery.onUpdateAvailable((version) => {
    updateVersion = version;
    updateToast.classList.remove("hidden");
    updateText.textContent = `Version ${version} available`;
    updateProgress.classList.add("hidden");
    updateProgress.value = 0;
    updateDownloadButton.classList.remove("hidden");
    updateDismissButton.classList.remove("hidden");
    updateRestartButton.classList.add("hidden");
  });

  window.liveGallery.onUpdateProgress((progress) => {
    updateToast.classList.remove("hidden");
    updateProgress.classList.remove("hidden");
    updateProgress.value = progress;
    updateText.textContent = `Downloading ${Math.round(progress)}%`;
    updateDownloadButton.classList.add("hidden");
    updateDismissButton.classList.add("hidden");
    updateRestartButton.classList.add("hidden");
  });

  window.liveGallery.onUpdateReady(() => {
    updateToast.classList.remove("hidden");
    updateText.textContent = `Version ${updateVersion} ready`;
    updateProgress.classList.add("hidden");
    updateDownloadButton.classList.add("hidden");
    updateDismissButton.classList.remove("hidden");
    updateRestartButton.classList.remove("hidden");
  });

  updateDownloadButton.addEventListener("click", () => {
    updateText.textContent = "Downloading...";
    updateProgress.value = 0;
    updateProgress.classList.remove("hidden");
    updateDownloadButton.classList.add("hidden");
    updateDismissButton.classList.add("hidden");
    window.liveGallery.downloadUpdate();
  });
  updateDismissButton.addEventListener("click", () =>
    updateToast.classList.add("hidden"),
  );
  updateRestartButton.addEventListener("click", () =>
    window.liveGallery.installUpdate(),
  );
}

function syncSettingsFromControls(): void {
  settings.rotationBoxes = rotationBoxesInput.value;
  settings.rotationTime = Math.max(1, Number(rotationTimeInput.value) || 1);
  settings.autoLive = autoLiveInput.checked;
  settings.jwServerHost = jwServerHostInput.value.trim();
  settings.uiZoom = Number(uiZoomInput.value) || 100;
  settings.accentTheme = readAccentTheme(accentThemeInput.value);
  alertInputs.forEach(({ key, input }) => {
    settings[key] = input.checked;
  });
}

function syncControlsFromSettings(): void {
  rotationBoxesInput.value = settings.rotationBoxes;
  rotationTimeInput.value = String(settings.rotationTime);
  autoLiveInput.checked = settings.autoLive;
  jwServerHostInput.value = settings.jwServerHost;
  uiZoomInput.value = String(settings.uiZoom);
  accentThemeInput.value = settings.accentTheme;
  showAccentTheme(settings.accentTheme);
  syncAlertSoundControl();
  syncAudioOutputButton();
  alertInputs.forEach(({ key, input }) => {
    input.checked = settings[key];
  });
  syncRotationControlsVisibility();
  updateRotationBoxesValidity();
}

function syncRotationControlsVisibility(): void {
  const isRotating = settings.muteRotation;
  if (!isRotating && rotateMenu.matches(":popover-open"))
    rotateMenu.hidePopover();
  rotateToggleButton.classList.toggle("is-on", isRotating);
  rotateToggleButton.setAttribute("aria-pressed", String(isRotating));
  rotateToggleButton.title = isRotating
    ? "Turn audio rotation off (hover or press Arrow Down for settings)"
    : "Turn audio rotation on";
}

function sanitizeRotationBoxesInput(): void {
  rotationBoxesInput.value = rotationBoxesInput.value.replace(/[^\d\s-]/g, " ");
  updateRotationBoxesValidity();
}

function updateRotationBoxesValidity(): boolean {
  const error = getRotationSyntaxError(rotationBoxesInput.value);
  rotationBoxesInput.setAttribute("aria-invalid", String(Boolean(error)));
  rotationBoxesInput.title = error ?? "";
  return !error;
}

function saveState(): void {
  localStorage.setItem("live-gallery-boxes", JSON.stringify(boxes));
  localStorage.setItem("live-gallery-settings", JSON.stringify(settings));
}

function loadState(): void {
  const params = new URLSearchParams(window.location.search);
  const sharedBoxes = deserializeBoxes(params.get("boxes"));
  const storedBoxes = readBoxes(readStoredJson("live-gallery-boxes"));

  Object.assign(
    settings,
    readSettings(readStoredJson("live-gallery-settings")),
  );
  syncControlsFromSettings();
  boxes.splice(
    0,
    boxes.length,
    ...(sharedBoxes.length > 0 ? sharedBoxes : storedBoxes),
  );
}

// A missing or unreadable entry reads as nothing, so the app starts with its defaults.
function readStoredJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
  } catch {
    return null;
  }
}

// Works like a video player's volume control: the bell mutes and unmutes, the slider
// sets the level, and sliding to 0 mutes. Muting keeps the last volume.
function syncAlertSoundControl(): void {
  const audible = settings.alertSound && settings.alertVolume > 0;
  const volume = settings.alertSound ? settings.alertVolume : 0;
  alertSoundButton.innerHTML = icon(audible ? "bell" : "bell-off", "h-4 w-4");
  alertSoundButton.classList.toggle("btn-muted", audible);
  alertSoundButton.classList.toggle("is-alert", !audible);
  const label = audible
    ? `Alert beeps at ${volume}% (click to mute)`
    : "Alert beeps muted (click to unmute)";
  alertSoundButton.title = label;
  alertSoundButton.setAttribute("aria-label", label);
  alertVolumeInput.value = String(volume);
  alertVolumeValue.textContent = `${volume}%`;
}

function openAlertVolume(): void {
  window.clearTimeout(alertVolumeCloseTimer);
  if (!alertVolumePopover.matches(":popover-open")) {
    alertVolumePopover.showPopover();
  }
}

function closeAlertVolume(): void {
  window.clearTimeout(alertVolumeCloseTimer);
  if (alertVolumePopover.matches(":popover-open")) {
    alertVolumePopover.hidePopover();
  }
}

// The short delay lets the pointer cross the gap from the bell to the popover.
function closeAlertVolumeSoon(): void {
  window.clearTimeout(alertVolumeCloseTimer);
  alertVolumeCloseTimer = window.setTimeout(() => {
    if (!alertSoundControl.querySelector(":focus-visible")) {
      closeAlertVolume();
    }
  }, 250);
}

function toggleAlertSound(): void {
  const audible = settings.alertSound && settings.alertVolume > 0;
  settings.alertSound = !audible;
  if (settings.alertSound && settings.alertVolume === 0) {
    settings.alertVolume = 100;
  }
  syncAlertSoundControl();
  saveState();
  alertController.render();
}

function setAlertVolumeFromSlider(): void {
  settings.alertVolume = clampAlertVolume(Number(alertVolumeInput.value));
  settings.alertSound = settings.alertVolume > 0;
  syncAlertSoundControl();
}

function syncAudioOutputButton(): void {
  const mode = settings.monoOutput ? "mono" : "stereo";
  audioOutputButton.innerHTML = icon(
    settings.monoOutput ? "speaker-mono" : "speaker-stereo",
    "h-4 w-4",
  );
  audioOutputButton.classList.toggle("is-on", settings.monoOutput);
  const label = `Audio output: ${mode} (click for ${settings.monoOutput ? "stereo" : "mono"})`;
  audioOutputButton.title = label;
  audioOutputButton.setAttribute("aria-label", label);
}

function toggleMonoOutput(): void {
  settings.monoOutput = !settings.monoOutput;
  syncAudioOutputButton();
  boxes.forEach(syncPlayerConfig);
  saveState();
}

function render(): void {
  gallery.replaceChildren();
  const previous = Array.from(elements.values());
  elements.clear();
  previous.forEach((entry) => entry.session.dispose());
  meterStates.clear();
  meterClipHoldUntil.clear();
  signalTracker.clear();
  boxes.forEach((box, index) => {
    renderBox(box, index);
    // A loaded wall fades in box by box, capped so a big wall is not slow to appear.
    elements.get(box.id)!.root.style.animationDelay =
      `${Math.min(index * 25, 250)}ms`;
  });
  syncWallEmpty();
  syncListenButtons();
  alertController.resetAll();
  saveState();
  restartRotation();
}

function addBox(): GalleryBox {
  const box = makeBox();
  boxes.push(box);
  renderBox(box, boxes.length - 1);
  syncListenButtons();
  saveState();
  restartRotation();
  return box;
}

// A new box opens on its edit form, ready for a name and a source, so adding one is not a
// second click on Edit. Only the empty wall offers the quick ways to start (see initWallEmpty).
// The form starts on the previous box's type, since a wall is often built from one kind of
// source. Only the form's choice changes: the box stays empty until it is saved, which
// matters for Screen Share, whose page would load at once.
function addBoxWithForm(): void {
  const previousType = boxes[boxes.length - 1]?.type;
  const { form, root } = elements.get(addBox().id)!;
  if (previousType) {
    changeFormType(form, previousType);
  }
  setEditing(form, true);
  root.scrollIntoView({ block: "nearest" });
  form.querySelector<HTMLInputElement>('[name="name"]')!.focus();
}

function renderBox(box: GalleryBox, index: number, isEditing = false): void {
  const root = document.createElement("article");
  root.className =
    "bg-surface relative m-1 h-fit w-[calc(279px*var(--box-scale))] max-w-[calc(100%-0.5rem)] border-hairline overflow-hidden rounded-md border";
  root.classList.add("box-enter");
  root.setAttribute("role", "group");
  root.innerHTML = `
        <div class="box-header">
          <button class="drag-handle btn box-tool-btn cursor-grab" title="Drag to reorder this box" aria-label="Drag to reorder this box">${icon("grip")}</button>
          <span class="box-header-name"></span>
          <button class="listen btn box-tool-btn box-tool-btn-first" aria-label="Listen to this box"></button>
          <button class="reload btn box-tool-btn" title="Reload this box" aria-label="Reload this box">${icon("refresh")}</button>
          <button class="copy-url btn box-tool-btn" title="Copy this box's URL" aria-label="Copy this box's URL">${icon("copy")}</button>
          <button class="edit btn box-tool-btn" title="Edit this box" aria-label="Edit this box">${icon("pencil")}</button>
          <button class="make-main btn box-tool-btn"></button>
          <button class="expand btn box-tool-btn" title="Expand this box" aria-label="Expand this box">${icon("maximize")}</button>
          <span class="box-tool-divider" aria-hidden="true"></span>
          <button class="remove btn btn-danger box-tool-btn" title="Remove this box (you can undo)" aria-label="Remove this box">${icon("trash")}</button>
        </div>
        <form class="box-form material hidden grid-cols-1 gap-1.5 rounded-lg p-2">
          <div class="relative">
            <input name="name" class="field field-sm w-full pr-24" type="text" placeholder="Name (optional)" aria-label="Box name" />
            <span class="source-type-name" aria-hidden="true"></span>
          </div>
          <div class="source-types" role="radiogroup" aria-label="Source type">
            ${(Object.keys(boxTypeIcons) as BoxType[])
              .map(
                (type) =>
                  `<label class="source-type" title="${boxTypeLabels[type]}"><input type="radio" name="type" value="${type}" aria-label="${boxTypeLabels[type]}" />${icon(boxTypeIcons[type], "h-4 w-4")}</label>`,
              )
              .join("")}
          </div>
          <div class="value-slot"></div>
          <div class="mt-1 flex justify-center gap-2">
            <button type="button" class="cancel btn btn-sm btn-gray min-w-16">Cancel</button>
            <button type="submit" class="btn btn-sm btn-primary min-w-16">Save</button>
          </div>
        </form>
        <div class="viewport relative bg-black overflow-hidden">
          <div class="box-chip">
            <span class="box-dot"></span>
            <span class="box-number cursor-grab tabular-nums select-none" title="Drag to reorder this box"></span>
            <strong class="box-title"></strong>
            <span class="box-listen" title="You are hearing this box">${icon("volume-2", "h-3 w-3")}</span>
            <span class="box-state"></span>
          </div>
          <div class="player-frame relative mr-2.5 aspect-video overflow-hidden">
            <webview class="player absolute bg-black top-0 left-0 h-[160%] w-[160%] origin-top-left scale-[0.625]" style="color-scheme: light" allowpopups></webview>
          </div>
          <canvas class="meter pointer-events-none absolute top-0 right-0 h-full w-2.5 bg-black" width="10" height="180"></canvas>
          <div class="alert-overlay pointer-events-none absolute inset-x-0 top-0 z-20 hidden"></div>
          <div class="empty-state pointer-events-none absolute inset-0" aria-hidden="true"><span>No source</span></div>
        </div>`;

  const webview = root.querySelector<Electron.WebviewTag>("webview")!;
  const canvas = root.querySelector<HTMLCanvasElement>("canvas")!;
  webview.setAttribute("preload", window.liveGallery.guestPreloadUrl);
  webview.setAttribute(
    "useragent",
    navigator.userAgent.replace(/\sElectron\/\S+/g, ""),
  );
  // A box must not resize the window itself, only this page may, as it knows whether the
  // window was already full screen. Without disableHtmlFullscreenWindowResize, leaving one
  // video's full screen makes Electron take the window out of full screen for every other box.
  webview.setAttribute(
    "webpreferences",
    "contextIsolation=yes,nodeIntegration=no,webSecurity=no,disableHtmlFullscreenWindowResize=yes",
  );
  const session = createBoxSession({
    boxId: box.id,
    view: webview,
    config: () => ({
      muted: box.muted,
      levels: settings.audioLevels,
      phaseMetrics: settings.alertAudioPhaseMismatch,
      monoOutput: settings.monoOutput,
      autoLive: settings.autoLive,
    }),
    now: () => Date.now(),
    signals: signalTracker,
    alerts: alertController,
    meter: {
      show: (reading) => {
        const debugWindow = window as DebugWindow;
        debugWindow.liveGalleryDebug ??= {};
        debugWindow.liveGalleryDebug.audioLevels ??= {};
        debugWindow.liveGalleryDebug.audioLevels[box.id] = {
          ...reading,
          receivedAt: Date.now(),
        };
        updateMeter(canvas, box.id, reading);
      },
      clear: () => clearMeter(canvas, box.id),
    },
    onRequest: (request) => handleGuestRequest(box, request),
  });

  const entry: BoxElements = {
    root,
    title: root.querySelector<HTMLElement>(".box-title")!,
    state: root.querySelector<HTMLElement>(".box-state")!,
    headerName: root.querySelector<HTMLElement>(".box-header-name")!,
    number: root.querySelector<HTMLElement>(".box-number")!,
    form: root.querySelector<HTMLFormElement>(".box-form")!,
    viewport: root.querySelector<HTMLElement>(".viewport")!,
    emptyState: root.querySelector<HTMLElement>(".empty-state")!,
    webview,
    canvas,
    listenButton: root.querySelector<HTMLButtonElement>(".listen")!,
    mainButton: root.querySelector<HTMLButtonElement>(".make-main")!,
    alertOverlay: root.querySelector<HTMLElement>(".alert-overlay")!,
    session,
  };
  const { number, form } = entry;
  const dragHandle = root.querySelector<HTMLButtonElement>(".drag-handle")!;
  const expandButton = root.querySelector<HTMLButtonElement>(".expand")!;

  root.dataset.id = box.id;
  [dragHandle, number].forEach((dragTarget) => {
    dragTarget.draggable = true;
  });
  number.textContent = String(index + 1);
  syncBoxControls(entry, box, isEditing);

  entry.mainButton.addEventListener("click", () => toggleMainBox(box));
  expandButton.addEventListener("click", () => {
    toggleExpanded(root);
    syncExpandButtonTitle(expandButton, root);
  });
  syncExpandButtonTitle(expandButton, root);
  root
    .querySelector<HTMLButtonElement>(".edit")!
    .addEventListener("click", () => {
      setEditing(form, true);
      form.querySelector<HTMLInputElement>('[name="name"]')!.focus();
    });
  root
    .querySelector<HTMLButtonElement>(".reload")!
    .addEventListener("click", () => loadWebview(box, true));
  root
    .querySelector<HTMLButtonElement>(".copy-url")!
    .addEventListener("click", () => {
      copyBoxUrl(box);
    });
  root
    .querySelector<HTMLButtonElement>(".remove")!
    .addEventListener("click", () => removeBox(box.id));
  entry.listenButton.addEventListener("click", (event) => {
    const keepOthers = event.ctrlKey || event.metaKey;
    if (!keepOthers) {
      disableRotationAudio();
    }
    setHeard(heardAfterClick(boxes, box.id, keepOthers));
  });
  root
    .querySelector<HTMLButtonElement>(".cancel")!
    .addEventListener("click", () => setEditing(form, false));
  form.querySelector(".source-types")!.addEventListener("change", () => {
    changeFormType(form, getFormType(form));
  });

  root.addEventListener("dragstart", (event) => {
    const dragSource =
      event.target instanceof HTMLElement ? event.target : null;
    if (!dragSource?.closest(".drag-handle, .box-number")) {
      event.preventDefault();
      return;
    }

    draggedId = box.id;
    root.classList.add("box-dragging");
    gallery.classList.add("gallery-dragging");
    event.dataTransfer?.setData("text/plain", box.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setDragImage(root, root.offsetWidth / 2, 10);
    }
  });
  root.addEventListener("dragend", () => {
    draggedId = "";
    root.classList.remove("box-dragging");
    gallery.classList.remove("gallery-dragging");
  });
  root.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
  });
  root.addEventListener("drop", (event) => {
    event.preventDefault();
    moveBox(draggedId, box.id);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const nextType = formText(formData, "type", "YT") as BoxType;
    const rawValue = formText(formData, "value");
    clearBoxValueError(form);
    box.name = formText(formData, "name");
    box.type = nextType;
    box.value =
      box.type === "YT"
        ? extractYouTubeId(rawValue)
        : box.type === "SS"
          ? normalizeScreenShareFormValue(rawValue, box.value)
          : rawValue;
    setEditing(form, false);
    syncBoxControls(entry, box, false);
    loadWebview(box);
    saveState();
    restartRotation();
  });

  gallery.appendChild(root);
  elements.set(box.id, entry);
  syncBoxLabel(box.id);
  loadWebview(box);
}

function syncBoxControls(
  entry: BoxElements,
  box: GalleryBox,
  isEditing: boolean,
): void {
  entry.title.textContent = getBoxTitle(box);
  syncHeaderName(entry, box);
  setUnmuted(entry.root, !box.muted);
  setEditing(entry.form, isEditing);
  syncBoxLabel(box.id);

  (entry.form.elements.namedItem("name") as HTMLInputElement).value = box.name;
  setFormType(entry.form, box.type);
  setValueField(entry.form, box.type, box.value);

  if (box.type === "SS" && mics.length === 0) {
    void loadMics().then(() => {
      if (getFormType(entry.form) === "SS") {
        setValueField(entry.form, box.type, box.value);
      }
    });
  }
}

function getFormType(form: HTMLFormElement): BoxType {
  return ((form.elements.namedItem("type") as RadioNodeList).value ||
    "YT") as BoxType;
}

function setFormType(form: HTMLFormElement, type: BoxType): void {
  (form.elements.namedItem("type") as RadioNodeList).value = type;
  form.querySelector(".source-type-name")!.textContent = boxTypeLabels[type];
}

// Switches the form to another source type, keeping what was typed unless it only makes
// sense for the old type (a screen share's settings), or putting in a pasted value.
function changeFormType(
  form: HTMLFormElement,
  type: BoxType,
  value?: string,
): void {
  const currentValue = value ?? formText(new FormData(form), "value");
  setFormType(form, type);
  setValueField(
    form,
    type,
    type === "SS"
      ? normalizeScreenShareFormValue("", currentValue)
      : isScreenShareValue(currentValue)
        ? ""
        : currentValue,
  );
  clearBoxValueError(form);
  if (type === "SS" && mics.length === 0) {
    void loadMics().then(() => {
      if (getFormType(form) === "SS") {
        setValueField(
          form,
          type,
          normalizeScreenShareFormValue("", currentValue),
        );
      }
    });
  }
}

// A pasted link picks its platform and becomes its video ID (YouTube, VdoCipher, JW Player
// under the server set in Settings), a file URL a Local File, any other link a Custom URL.
// Returns false for text that is not a link, which is left to the field.
function pasteSourceIntoForm(form: HTMLFormElement, text: string): boolean {
  const line = text.split(/\r?\n/).find((item) => item.trim()) ?? "";
  const source = detectSource(line, settings.jwServerHost);
  if (!source) {
    return false;
  }

  const type = getFormType(form);
  // A YouTube or VdoCipher page is also a web page: a Custom URL box keeps it as typed.
  if (type === "CU" && source.type !== "LF") {
    changeFormType(form, "CU", line.trim());
  } else {
    changeFormType(form, source.type, source.value);
  }
  showDetectedSource(form);
  return true;
}

// After a paste, the chosen platform's icon lights up, so it is clear the paste picked it.
function showDetectedSource(form: HTMLFormElement): void {
  form.classList.remove("source-detected");
  void form.offsetWidth;
  form.classList.add("source-detected");
  window.clearTimeout(Number(form.dataset.detectedTimer));
  form.dataset.detectedTimer = String(
    window.setTimeout(() => form.classList.remove("source-detected"), 1600),
  );
}

function setValueField(
  form: HTMLFormElement,
  type: BoxType,
  value: string,
): void {
  const screenShareValue = parseScreenShareValue(value);
  form.querySelector<HTMLElement>(".value-slot")!.innerHTML =
    type === "SS"
      ? `<select name="value" class="field field-sm w-full" aria-label="Microphone">
                <option value="${escapeAttribute(serializeScreenShareValue({ ...screenShareValue, micDeviceId: "" }))}">No microphone</option>
                ${mics
                  .map(
                    (mic) =>
                      `<option value="${escapeAttribute(
                        serializeScreenShareValue({
                          ...screenShareValue,
                          micDeviceId: mic.deviceId,
                        }),
                      )}" ${screenShareValue.micDeviceId === mic.deviceId ? "selected" : ""}>${escapeHtml(mic.label)}</option>`,
                  )
                  .join("")}
              </select>`
      : type === "LF"
        ? `<div class="flex w-full gap-1.5">
                  <input name="value" class="field field-sm min-w-0 flex-1" type="text" placeholder="Choose audio or video file" value="${escapeAttribute(value)}" readonly />
                  <button type="button" class="browse-local-file btn btn-sm btn-gray">Browse…</button>
                </div>`
        : `<div class="flex w-full gap-1.5">
                  <input name="value" class="field field-sm min-w-0 flex-1" type="text" placeholder="${boxValuePlaceholders[type] ?? "URL or ID"}" aria-label="${boxValuePlaceholders[type] ?? "URL or ID"}" value="${escapeAttribute(value)}" />
                  <button type="button" class="paste-source btn btn-sm btn-gray gap-1" title="Paste a link from any platform: the platform is picked for you">${icon("clipboard", "h-3 w-3")}Paste</button>
                </div>`;
  const control = form.elements.namedItem("value");
  if (
    control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement
  ) {
    control.addEventListener("input", () => clearBoxValueError(form));
  }
  const browseLocalFileButton =
    form.querySelector<HTMLButtonElement>(".browse-local-file");
  if (
    type === "LF" &&
    browseLocalFileButton &&
    control instanceof HTMLInputElement
  ) {
    browseLocalFileButton.addEventListener("click", () => {
      window.liveGallery
        .selectLocalMediaFile()
        .then((fileUrl) => {
          if (!fileUrl) {
            return;
          }

          control.value = fileUrl;
          clearBoxValueError(form);
        })
        .catch((error) => {
          console.error("Could not choose local file:", error);
          showToast("Could not choose file", "error");
        });
    });
  }
  form
    .querySelector<HTMLButtonElement>(".paste-source")
    ?.addEventListener("click", () => {
      navigator.clipboard
        .readText()
        .then((text) => {
          if (
            !pasteSourceIntoForm(form, text) &&
            control instanceof HTMLInputElement
          ) {
            control.value =
              type === "YT" ? extractYouTubeId(text) : text.trim();
            clearBoxValueError(form);
          }
        })
        .catch(() =>
          showToast(`Press ${pasteShortcut} in the field to paste`, "primary"),
        );
    });
  if (type !== "LF" && control instanceof HTMLInputElement) {
    control.addEventListener("paste", (event) => {
      const pastedText = event.clipboardData?.getData("text");
      if (pastedText && pasteSourceIntoForm(form, pastedText)) {
        event.preventDefault();
      }
    });
  }
}

function clearBoxValueError(form: HTMLFormElement): void {
  const control = form.elements.namedItem("value");
  if (
    !(
      control instanceof HTMLInputElement ||
      control instanceof HTMLSelectElement
    )
  ) {
    return;
  }

  control.removeAttribute("aria-invalid");
  control.title = "";
}

function parseScreenShareValue(value: string): ScreenShareValue {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return {
      micDeviceId: textOf(parsed.micDeviceId),
      sourceId: textOf(parsed.sourceId),
      sourceName: textOf(parsed.sourceName),
      displayId: textOf(parsed.displayId),
    };
  } catch {
    return {
      micDeviceId: "",
      sourceId: "",
      sourceName: "",
      displayId: "",
    };
  }
}

function isScreenShareValue(value: string): boolean {
  if (!value.trim()) {
    return false;
  }

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      ("micDeviceId" in parsed ||
        "sourceId" in parsed ||
        "sourceName" in parsed ||
        "displayId" in parsed)
    );
  } catch {
    return false;
  }
}

function serializeScreenShareValue(value: ScreenShareValue): string {
  return JSON.stringify({
    micDeviceId: value.micDeviceId,
    sourceId: value.sourceId,
    sourceName: value.sourceName,
    displayId: value.displayId,
  });
}

function normalizeScreenShareFormValue(
  rawValue: string,
  previousValue: string,
): string {
  const value = parseScreenShareValue(rawValue);
  const previous = parseScreenShareValue(previousValue);
  return serializeScreenShareValue({
    micDeviceId: value.micDeviceId,
    sourceId: value.sourceId || previous.sourceId,
    sourceName: value.sourceName || previous.sourceName,
    displayId: value.displayId || previous.displayId,
  });
}

function handleGuestRequest(box: GalleryBox, request: GuestRequest): void {
  if (request.type === "screen-share-source") {
    rememberScreenShareSource(box, request.source);
  } else if (request.type === "screen-share-ended") {
    resetScreenShareSource(box);
  } else if (request.type === "open-screen-share-picker") {
    openScreenSharePicker(box.id).catch((error) => {
      console.error("Could not open screen share picker:", error);
      showToast("Could not load windows", "error");
    });
  } else if (request.type === "escape") {
    closeExpandedBox();
  }
}

function rememberScreenShareSource(
  box: GalleryBox,
  source: { id: string },
): void {
  if (box.type !== "SS") {
    return;
  }

  const value = parseScreenShareValue(box.value);
  box.value = serializeScreenShareValue({
    ...value,
    sourceId: source.id,
    sourceName: "",
    displayId: "",
  });
  saveState();

  const entry = elements.get(box.id);
  if (entry) {
    setValueField(entry.form, box.type, box.value);
  }
}

function resetScreenShareSource(box: GalleryBox): void {
  if (box.type !== "SS") {
    return;
  }

  const value = parseScreenShareValue(box.value);
  box.value = serializeScreenShareValue({
    ...value,
    sourceId: "",
    sourceName: "",
    displayId: "",
  });
  saveState();

  const entry = elements.get(box.id);
  if (entry) {
    entry.session.resetHealth();
    setValueField(entry.form, box.type, box.value);
    entry.session.send({ type: "reset-screen-share" });
  }
}

async function openScreenSharePicker(boxId: string): Promise<void> {
  const box = boxes.find((item) => item.id === boxId);
  if (!box || box.type !== "SS") {
    return;
  }

  const sources = await window.liveGallery.getDesktopSources();
  const overlay = document.createElement("section");
  overlay.className =
    "fixed inset-0 z-300 grid place-items-center bg-black/65 p-4";
  overlay.setAttribute("aria-label", "Select a screen or window");
  overlay.innerHTML = `
        <div class="bg-surface grid h-[min(760px,calc(100vh-2rem))] w-[min(1120px,calc(100vw-2rem))] grid-rows-[auto_1fr] gap-4 rounded-xl border border-hairline-strong p-5 shadow-2xl shadow-black/60">
          <div class="flex min-w-0 items-center justify-between gap-3">
            <h2 class="truncate text-[15px] font-semibold">Select a screen or window</h2>
            <div class="flex gap-2">
              <button type="button" class="screen-picker-reset btn btn-gray">Reset</button>
              <button type="button" class="screen-picker-cancel btn btn-gray">Cancel</button>
            </div>
          </div>
          <div class="screen-picker-sources grid min-h-0 auto-rows-min grid-cols-[repeat(auto-fill,minmax(280px,1fr))] content-start gap-3 overflow-auto pr-1"></div>
        </div>
    `;

  const close = (): void => overlay.remove();
  const renderSources = (items: DesktopSource[]): void => {
    const sourcesNode = overlay.querySelector<HTMLElement>(
      ".screen-picker-sources",
    )!;
    sourcesNode.replaceChildren();
    const selected = findSavedDesktopSource(
      items,
      parseScreenShareValue(box.value),
    );
    items.forEach((source) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = [
        "grid",
        "grid-rows-[auto_1.25rem]",
        "gap-2",
        "rounded-lg",
        "border",
        "p-2",
        "text-left",
        "text-xs",
        "text-label",
        "transition",
        source === selected
          ? "border-accent bg-accent/15"
          : "border-hairline bg-surface-2 hover:border-hairline-strong hover:bg-surface-3",
      ].join(" ");

      const image = document.createElement("img");
      image.alt = "";
      image.src = source.thumbnail;
      image.className =
        "aspect-video w-full rounded-md bg-black object-contain";

      const label = document.createElement("span");
      label.className = "truncate";
      label.textContent = source.name;

      button.title = source.name;
      button.append(image, label);
      button.addEventListener("click", () => {
        sendCommand(boxId, { type: "start-screen-share", source });
        close();
      });
      sourcesNode.appendChild(button);
    });
  };

  overlay
    .querySelector<HTMLButtonElement>(".screen-picker-cancel")!
    .addEventListener("click", close);
  overlay
    .querySelector<HTMLButtonElement>(".screen-picker-reset")!
    .addEventListener("click", () => {
      resetScreenShareSource(box);
      close();
    });
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
    }
  });

  renderSources(sources);
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLButtonElement>(".screen-picker-cancel")!.focus();
}

function findSavedDesktopSource(
  sources: DesktopSource[],
  saved: ScreenShareValue,
): DesktopSource | null {
  return sources.find((source) => source.id === saved.sourceId) ?? null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

async function loadMics(): Promise<void> {
  if (mics.length > 0) {
    return;
  }

  if (micsPromise) {
    return micsPromise;
  }

  micsPromise = loadMicsOnce().finally(() => {
    micsPromise = null;
  });
  return micsPromise;
}

async function loadMicsOnce(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        autoGainControl: false,
        echoCancellation: false,
        noiseSuppression: false,
      },
    });
    stream.getTracks().forEach((track) => track.stop());
    const devices = await navigator.mediaDevices.enumerateDevices();
    mics = devices
      .filter((device) => device.kind === "audioinput")
      .sort((a, b) =>
        a.label.localeCompare(b.label, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
  } catch (error) {
    console.error("Error accessing microphones:", error);
  }
}

function setEditing(form: HTMLFormElement, isEditing: boolean): void {
  form.classList.toggle("hidden", !isEditing);
  form.classList.toggle("grid", isEditing);
}

// The tooltip depends on what else is heard, so every box's button is synced together.
function syncListenButtons(): void {
  const heardCount = boxes.filter((box) => !box.muted).length;
  boxes.forEach((box) => {
    const button = elements.get(box.id)?.listenButton;
    if (!button) {
      return;
    }

    const heard = !box.muted;
    button.innerHTML = icon(heard ? "volume-2" : "volume-x");
    button.classList.toggle("is-on", heard);
    button.setAttribute("aria-pressed", String(heard));
    button.title =
      heard && heardCount === 1
        ? "Mute this box"
        : `Hear only this box\n${modifierKey}+click: ${heard ? "mute just this box" : "add it to what you hear"}`;
  });
}

// Makes this the main box, in place of any other, or the main box an even one again.
function toggleMainBox(box: GalleryBox): void {
  const makeMain = !box.main;
  boxes.forEach((item) => {
    item.main = item === box && makeMain;
    syncBoxLabel(item.id);
  });
  layOutWall();
  saveState();
  elements.get(box.id)?.root.scrollIntoView({ block: "nearest" });
}

function syncMainButton(button: HTMLButtonElement, isMain: boolean): void {
  const label = isMain
    ? "Back to equal box sizes"
    : "Make this the main box, with the others around it";
  button.innerHTML = icon(isMain ? "layout-grid" : "layout-main");
  button.title = label;
  button.setAttribute("aria-label", label);
}

// Expanded, the button says where it goes, since it is the way back to the wall.
function syncExpandButtonTitle(
  button: HTMLButtonElement,
  root: HTMLElement,
): void {
  const expanded = root.classList.contains("box-expanded");
  const label = expanded ? "Back to the wall (Esc)" : "Expand this box";
  button.innerHTML = expanded
    ? `${icon("minimize")}<span class="box-tool-label">Back to wall</span>`
    : icon("maximize");
  button.title = label;
  button.setAttribute(
    "aria-label",
    expanded ? "Back to the wall" : "Expand this box",
  );
}

function syncHeaderName(entry: BoxElements, box: GalleryBox): void {
  entry.headerName.textContent = `${boxes.indexOf(box) + 1}  ${getBoxTitle(box)}`;
}

function setUnmuted(root: HTMLElement, isUnmuted: boolean): void {
  root.classList.toggle("box-unmuted", isUnmuted);
}

function toggleExpanded(root: HTMLElement): void {
  root.classList.toggle("box-expanded");
}

function closeExpandedBox(): boolean {
  const root = gallery.querySelector<HTMLElement>(
    ".box-expanded:not(.box-leave)",
  );
  if (!root) {
    return false;
  }

  root.classList.remove("box-expanded");
  const expandButton = root.querySelector<HTMLButtonElement>(".expand");
  if (expandButton) {
    syncExpandButtonTitle(expandButton, root);
  }
  return true;
}

function updateBoxNumbers(): void {
  boxes.forEach((box, index) => {
    const entry = elements.get(box.id)!;
    entry.number.textContent = String(index + 1);
    syncHeaderName(entry, box);
    syncBoxLabel(box.id);
  });
}

function loadWebview(box: GalleryBox, forceReload = false): void {
  const entry = elements.get(box.id);
  if (!entry) {
    return;
  }

  const src = getPlayerUrl(box, settings);
  entry.emptyState.classList.toggle("hidden", Boolean(src));
  entry.webview.classList.toggle("hidden", !src);
  entry.session.load(src, forceReload);
}

function sendCommand(boxId: string, command: GalleryCommand): void {
  elements.get(boxId)?.session.send(command);
}

// Sends the box's mute and the audio and YouTube settings to its player.
function syncPlayerConfig(box: GalleryBox): void {
  elements.get(box.id)?.session.syncConfig();
}

function setHeard(heard: Set<string>): void {
  boxes.forEach((box) => {
    const muted = !heard.has(box.id);
    const entry = elements.get(box.id);
    if (!entry || box.muted === muted) {
      return;
    }

    box.muted = muted;
    setUnmuted(entry.root, !muted);
    syncBoxLabel(box.id);
    syncPlayerConfig(box);
  });
  syncListenButtons();
  saveState();
}

function disableRotationAudio(): void {
  if (!settings.muteRotation) {
    return;
  }

  settings.muteRotation = false;
  updateAllSettings();
  showToast("Rotate audio turned off", "primary");
}

function copyBoxUrl(box: GalleryBox): void {
  const url = getSourceUrl(box, settings);
  if (!url) {
    showToast(
      box.type === "SS" ? "Screen share has no URL" : "No URL to copy",
      "error",
    );
    return;
  }

  window.liveGallery
    .copyText(url)
    .then(() => showToast("URL copied"))
    .catch((error: unknown) => {
      console.error("Could not copy URL:", error);
      showToast("Could not copy URL", "error");
    });
}

function removeBox(boxId: string): void {
  const index = boxes.findIndex((box) => box.id === boxId);
  if (index < 0) {
    return;
  }

  const [removed] = boxes.splice(index, 1);
  forgetBox(removed.id);

  updateBoxNumbers();
  syncListenButtons();
  saveState();
  restartRotation();

  showToast(`Removed box ${index + 1}`, "primary", {
    label: "Undo",
    run: () => restoreBox(removed, index),
  });
}

// Drops everything the app holds for a box that has left the wall.
function forgetBox(boxId: string): void {
  const root = elements.get(boxId)?.root;
  if (root) {
    fadeOutAndRemove(root);
  }
  const session = elements.get(boxId)?.session;
  elements.delete(boxId);
  session?.dispose();
}

// The box is already gone from the wall's state; this only lets it fade before it leaves the page.
function fadeOutAndRemove(root: HTMLElement): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.remove();
    return;
  }

  root.classList.add("box-leave");
  root.setAttribute("aria-hidden", "true");
  root.addEventListener("animationend", (event) => {
    if (event.target === root) {
      root.remove();
    }
  });
  // In case the animation never runs, such as in a background window.
  window.setTimeout(() => root.remove(), 400);
}

function restoreBox(box: GalleryBox, index: number): void {
  const at = Math.min(index, boxes.length);
  // Another box may have become the main one since.
  box.main &&= !boxes.some((item) => item.main);
  boxes.splice(at, 0, box);
  renderBox(box, at);
  const next = boxes[at + 1];
  if (next) {
    gallery.insertBefore(
      elements.get(box.id)!.root,
      elements.get(next.id)!.root,
    );
  }
  updateBoxNumbers();
  syncListenButtons();
  saveState();
  restartRotation();
}

function moveBox(sourceId: string, targetId: string): void {
  if (!sourceId || sourceId === targetId) {
    return;
  }

  const sourceIndex = boxes.findIndex((box) => box.id === sourceId);
  const targetIndex = boxes.findIndex((box) => box.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) {
    return;
  }

  const [source] = boxes.splice(sourceIndex, 1);
  boxes.splice(targetIndex, 0, source);
  const sourceRoot = elements.get(sourceId)!.root;
  const nextBox = boxes[targetIndex + 1];
  gallery.insertBefore(
    sourceRoot,
    nextBox ? elements.get(nextBox.id)!.root : null,
  );
  updateBoxNumbers();
  saveState();
  restartRotation();
}

function clearMeter(canvas: HTMLCanvasElement, boxId: string): void {
  canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  meterClipHoldUntil.delete(boxId);
  meterStates.delete(boxId);
}

function updateMeter(
  canvas: HTMLCanvasElement,
  boxId: string,
  reading: LevelReading,
): void {
  if (!settings.audioLevels) {
    clearMeter(canvas, boxId);
    return;
  }

  updateMeterClipHold(boxId, reading);
  const state = meterStates.get(boxId) ?? {
    canvas,
    latest: { left: meterFloorDb, right: meterFloorDb },
    shown: { left: meterFloorDb, right: meterFloorDb },
    peak: {
      left: { db: meterFloorDb, heldUntil: 0 },
      right: { db: meterFloorDb, heldUntil: 0 },
    },
    dirty: true,
  };
  state.canvas = canvas;
  state.latest = { left: reading.left, right: reading.right };
  state.shown.left = Math.max(state.shown.left, reading.left);
  state.shown.right = Math.max(state.shown.right, reading.right);
  state.dirty = true;
  meterStates.set(boxId, state);

  if (!meterFrame) {
    lastMeterFrameAt = performance.now();
    meterFrame = requestAnimationFrame(stepMeters);
  }
}

function stepMeters(now: number): void {
  const elapsed = now - lastMeterFrameAt;
  if (elapsed < meterFrameMs) {
    meterFrame = requestAnimationFrame(stepMeters);
    return;
  }

  lastMeterFrameAt = now;
  const stepMs = Math.min(elapsed, 250);
  const fall = (stepMs / 1000) * meterReleaseDbPerSecond;
  let falling = false;

  meterStates.forEach((state, boxId) => {
    const left = Math.max(state.latest.left, state.shown.left - fall);
    const right = Math.max(state.latest.right, state.shown.right - fall);
    if (left !== state.shown.left || right !== state.shown.right) {
      state.shown = { left, right };
      state.dirty = true;
    }
    const peak = {
      left: nextPeak(state.peak.left, left, now, stepMs),
      right: nextPeak(state.peak.right, right, now, stepMs),
    };
    if (
      peak.left.db !== state.peak.left.db ||
      peak.right.db !== state.peak.right.db
    ) {
      state.dirty = true;
    }
    state.peak = peak;
    if (state.dirty) {
      drawMeter(state, boxId);
      state.dirty = false;
    }
    falling ||=
      peak.left.db > state.latest.left || peak.right.db > state.latest.right;
  });

  meterFrame = falling ? requestAnimationFrame(stepMeters) : 0;
}

function drawMeter(state: MeterState, boxId: string): void {
  const context = state.canvas.getContext("2d");
  if (!context) {
    return;
  }

  context.clearRect(0, 0, state.canvas.width, state.canvas.height);
  drawChannel(context, 0, state.shown.left, state.peak.left.db);
  drawChannel(
    context,
    state.canvas.width - meterBarWidth,
    state.shown.right,
    state.peak.right.db,
  );
  drawClipHoldTiles(context, boxId);
}

function updateMeterClipHold(boxId: string, reading: LevelReading): void {
  const now = performance.now();
  const hold = meterClipHoldUntil.get(boxId) ?? { left: 0, right: 0 };
  const holdUntil = now + 2000;

  if (reading.left >= audioClippingDb) {
    hold.left = holdUntil;
  }
  if (reading.right >= audioClippingDb) {
    hold.right = holdUntil;
  }

  meterClipHoldUntil.set(boxId, hold);
}

function drawClipHoldTiles(
  context: CanvasRenderingContext2D,
  boxId: string,
): void {
  const hold = meterClipHoldUntil.get(boxId);
  if (!hold) {
    return;
  }

  const now = performance.now();
  const width = meterBarWidth;
  const height = Math.max(2, Math.round(context.canvas.height * 0.03));

  context.fillStyle = "#ff0000";
  if (hold.left > now) {
    context.fillRect(0, 0, width, height);
  }
  if (hold.right > now) {
    context.fillRect(context.canvas.width - width, 0, width, height);
  }
}

function drawChannel(
  context: CanvasRenderingContext2D,
  x: number,
  db: number,
  peakDb: number,
): void {
  const width = meterBarWidth;
  const height = context.canvas.height;
  context.fillStyle = "#1c1d20";
  context.fillRect(x, 0, width, height);
  let accumulatedHeight = 0;

  meterRanges.forEach((range) => {
    if (db >= range.min) {
      const rangeHeight = range.fraction * height;
      const filledFraction = Math.min(db, range.max) - range.min;
      const filledHeight =
        (filledFraction / (range.max - range.min)) * rangeHeight;

      context.fillStyle = range.color;
      context.fillRect(
        x,
        height - accumulatedHeight - filledHeight,
        width,
        filledHeight,
      );
      accumulatedHeight += rangeHeight;
      // A dark line where the colour changes, so each range reads as its own block.
      if (db >= range.max && range.max >= -36 && range.max < 0) {
        context.fillStyle = "#000000";
        context.fillRect(x, Math.round(height - accumulatedHeight), width, 1);
      }
    }
  });

  if (peakDb > db) {
    const peak = meterPosition(peakDb);
    context.fillStyle = peak.color;
    context.fillRect(x, Math.round(height * (1 - peak.height)), width, 1);
  }
}

function restartRotation(): void {
  window.clearInterval(rotationTimer);
  if (!settings.muteRotation) {
    return;
  }

  let index = 0;
  const rotate = (): void => {
    const selected = selectRotationBoxes(boxes, settings.rotationBoxes);
    if (selected.length === 0) {
      return;
    }
    setHeard(new Set([selected[index % selected.length].id]));
    index += 1;
  };

  rotate();
  rotationTimer = window.setInterval(
    rotate,
    Math.max(1, settings.rotationTime) * 1000,
  );
}

function updateAllSettings(): void {
  sanitizeRotationBoxesInput();
  syncSettingsFromControls();
  syncRotationControlsVisibility();
  alertController.clearDisabled();
  boxes.forEach(syncPlayerConfig);
  saveState();
  restartRotation();
}

function saveSettingsFromDialog(): void {
  const previousJwServerHost = settings.jwServerHost;
  syncSettingsFromControls();
  alertController.clearDisabled();
  boxes.forEach(syncPlayerConfig);
  applyUiZoom();
  saveState();

  if (settings.jwServerHost !== previousJwServerHost) {
    boxes.filter((box) => box.type === "JW").forEach((box) => loadWebview(box));
  }

  showToast("Settings saved");
}

type ToastAction = { label: string; run: () => void };

// A toast with an action (Undo) stays long enough to reach it: 8 s instead of 1.8 s.
function showToast(
  message: string,
  variant: "success" | "primary" | "error" = "success",
  action?: ToastAction,
): void {
  window.clearTimeout(clipboardToastTimer);
  clipboardToastIcon.innerHTML = icon(
    variant === "error" ? "circle-alert" : "check",
    "h-4 w-4",
  );
  clipboardToastText.textContent = message;
  clipboardToast.dataset.variant = variant;
  clipboardToast.classList.remove("hidden");
  toastAction = action ?? null;
  clipboardToastAction.classList.toggle("hidden", !action);
  clipboardToastAction.textContent = action?.label ?? "";
  clipboardToastTimer = window.setTimeout(hideToast, action ? 8000 : 1800);
}

function hideToast(): void {
  window.clearTimeout(clipboardToastTimer);
  clipboardToast.classList.add("hidden");
  toastAction = null;
}

clipboardToastAction.addEventListener("click", () => {
  const action = toastAction;
  hideToast();
  action?.run();
});

document.getElementById("add-box")!.addEventListener("click", addBoxWithForm);

// With a monitor above, the pointer easily overshoots the toolbar and leaves the window, so
// the toolbar waits for it to come back. Moving down onto the wall hides it at once.
const appHeaderReveal = mustGet<HTMLElement>("app-header-reveal");
let toolbarLingerTimer = 0;
appHeaderReveal.addEventListener("mouseleave", (event) => {
  if (event.clientY >= 0) {
    return;
  }
  appHeaderReveal.classList.add("is-lingering");
  window.clearTimeout(toolbarLingerTimer);
  toolbarLingerTimer = window.setTimeout(
    () => appHeaderReveal.classList.remove("is-lingering"),
    TOOLBAR_LINGER_MS,
  );
});

document.getElementById("docs-button")!.addEventListener("click", () => {
  // The main process opens every window.open URL in the default browser.
  window.open(DOCS_URL, "_blank", "noopener");
});

// The Alerts panel is a side sheet, not a modal: the wall stays live and clickable beside
// it, and each row jumps to its box.
alertsButton.addEventListener("click", () => {
  presetMenu.open = false;
  if (alertsDialog.open) {
    alertsDialog.close();
    return;
  }

  alertController.render();
  alertsDialog.show();
  window.clearInterval(alertsListTimer);
  alertsListTimer = window.setInterval(
    () => alertController.renderList(),
    1000,
  );
});
alertsButton.setAttribute("aria-controls", "alerts-dialog");
alertsDialog.addEventListener("close", () => {
  window.clearInterval(alertsListTimer);
  alertsButton.setAttribute("aria-expanded", "false");
});
alertsDialog.addEventListener("toggle", () => {
  alertsButton.setAttribute("aria-expanded", String(alertsDialog.open));
});
alertsAckAllButton.addEventListener("click", () =>
  alertController.acknowledgeAll(),
);

function showSettingsPanel(panelId: string): void {
  settingsDialog
    .querySelectorAll<HTMLElement>(".settings-panel")
    .forEach((panel) => {
      panel.hidden = panel.id !== panelId;
    });
  settingsTabs.forEach((tab) => {
    tab.setAttribute("aria-pressed", String(tab.dataset.panel === panelId));
  });
}

settingsTabs.forEach((tab) => {
  tab.addEventListener("click", () => showSettingsPanel(tab.dataset.panel!));
});
// The browser cannot point at an invalid field on a hidden panel, so Save would seem to do
// nothing; show the field's panel first.
settingsForm.addEventListener(
  "invalid",
  (event) => {
    const panel = (event.target as HTMLElement).closest(".settings-panel");
    if (panel) {
      showSettingsPanel(panel.id);
    }
  },
  true,
);

document.getElementById("settings-button")!.addEventListener("click", () => {
  syncControlsFromSettings();
  settingsDialog.showModal();
});

// Picking an accent previews it. Closing without saving (Cancel, × or Esc) puts every
// control back, so an abandoned choice is not saved by the next toolbar change.
accentThemeInput.addEventListener("change", () =>
  showAccentTheme(readAccentTheme(accentThemeInput.value)),
);
settingsDialog.addEventListener("close", syncControlsFromSettings);

settingsForm.addEventListener("submit", (event) => {
  const { submitter } = event;
  if (submitter instanceof HTMLButtonElement && submitter.value === "default") {
    saveSettingsFromDialog();
  }
});

maxVolumeButton.addEventListener("click", () => {
  boxes.forEach((box) => sendCommand(box.id, { type: "max-volume" }));
  showToast("YouTube volume set to max", "primary");
});

document.getElementById("lowest-quality")!.addEventListener("click", () => {
  boxes.forEach((box) => sendCommand(box.id, { type: "lowest-quality" }));
  showToast("YouTube quality set to lowest", "primary");
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") {
    return;
  }

  if (alertsDialog.open && !document.querySelector("dialog[open]:modal")) {
    alertsDialog.close();
    event.preventDefault();
  } else if (closeExpandedBox()) {
    event.preventDefault();
    event.stopPropagation();
  }
});

alertSoundButton.addEventListener("click", toggleAlertSound);
alertSoundControl.addEventListener("pointerenter", openAlertVolume);
alertSoundControl.addEventListener("pointerleave", closeAlertVolumeSoon);
alertSoundControl.addEventListener("focusin", () => {
  if (alertVolumeReturningFocus) {
    alertVolumeReturningFocus = false;
    return;
  }
  if (alertSoundControl.querySelector(":focus-visible")) {
    openAlertVolume();
  }
});
alertSoundControl.addEventListener("focusout", (event) => {
  if (!alertSoundControl.contains(event.relatedTarget as Node | null)) {
    closeAlertVolume();
  }
});
alertSoundControl.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeAlertVolume();
    // Returning focus to the bell must not reopen the popover.
    alertVolumeReturningFocus = document.activeElement !== alertSoundButton;
    alertSoundButton.focus();
  }
});
alertVolumeInput.addEventListener("input", setAlertVolumeFromSlider);
alertVolumeInput.addEventListener("change", () => {
  saveState();
  alertController.render();
});
audioOutputButton.addEventListener("click", toggleMonoOutput);

rotateToggleButton.addEventListener("click", () => {
  settings.muteRotation = !settings.muteRotation;
  updateAllSettings();
  if (settings.muteRotation && !rotateMenu.matches(":popover-open"))
    rotateMenu.showPopover();
});
rotateToggleButton.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" && settings.muteRotation) {
    event.preventDefault();
    if (!rotateMenu.matches(":popover-open")) rotateMenu.showPopover();
    rotationBoxesInput.focus();
  }
});
rotateMenu.addEventListener("toggle", () => {
  rotateToggleButton.setAttribute(
    "aria-expanded",
    String(rotateMenu.matches(":popover-open")),
  );
});

[rotationBoxesInput, rotationTimeInput, autoLiveInput].forEach((input) => {
  input.addEventListener("change", updateAllSettings);
});
rotationBoxesInput.addEventListener("input", sanitizeRotationBoxesInput);

initWindowControls();
initPresetMenuControls();
initHoverMenus();
initZoomControls();
initSourceDropAndPaste();
initWallEmpty();
initUpdateControls();
loadMics().catch((error) => {
  console.error("Error preloading microphones:", error);
});
loadState();
layOutWall();
applyUiZoom();
render();
presetController.refresh();
