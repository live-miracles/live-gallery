import type { GallerySettings } from './settings.js';

export type BoxType = 'YT' | 'JW' | 'VC' | 'SS' | 'CU' | 'LF';

export type GalleryBox = {
    id: string;
    name: string;
    type: BoxType;
    value: string;
    muted: boolean;
};

const separator = '|';
const youtubeEmbedOrigin = 'https://live-gallery.local';
const youtubeIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export function createId(): string {
    return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
}

export function extractYouTubeId(input: string): string {
    const trimmed = input.trim();
    try {
        // A link pasted without its scheme (youtube.com/watch?v=...) counts too.
        const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
        const videoParam = url.searchParams.get('v');
        if (videoParam && youtubeIdPattern.test(videoParam)) {
            return videoParam;
        }

        const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
        const isYouTubeHost =
            hostname === 'youtube.com' ||
            hostname.endsWith('.youtube.com') ||
            hostname === 'youtube-nocookie.com' ||
            hostname.endsWith('.youtube-nocookie.com');
        const pathId = url.pathname
            .split('/')
            .filter(Boolean)
            .find((segment, index, segments) => {
                if (hostname === 'youtu.be') {
                    return index === 0 && youtubeIdPattern.test(segment);
                }

                return (
                    isYouTubeHost &&
                    // 'video' is YouTube Studio: studio.youtube.com/video/<id>/livestreaming
                    ['embed', 'live', 'shorts', 'v', 'video'].includes(segments[index - 1] ?? '') &&
                    youtubeIdPattern.test(segment)
                );
            });

        if (pathId) {
            return pathId;
        }
    } catch {
        return trimmed;
    }

    return trimmed;
}

// What a pasted line is, if it can be a box: a YouTube link, a VdoCipher live player link,
// a link under the JW Player server set in Settings, an HLS stream or any other web
// address, or a local file URL.
export function detectSource(
    input: string,
    jwServerHost = '',
): { type: BoxType; value: string } | null {
    const text = input.trim();
    if (!text) {
        return null;
    }

    if (text.startsWith('file://')) {
        return { type: 'LF', value: text };
    }

    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return null;
    }

    if (youtubeIdPattern.test(extractYouTubeId(text))) {
        return { type: 'YT', value: extractYouTubeId(text) };
    }

    const vdoCipherId = url.searchParams.get('liveId');
    if (url.hostname.toLowerCase().endsWith('vdocipher.com') && vdoCipherId) {
        return { type: 'VC', value: vdoCipherId };
    }

    if (jwServerHost.trim()) {
        const jwPrefix = normalizeJwServerHost(jwServerHost).toLowerCase();
        const jwValue = text.slice(jwPrefix.length).replace(/[?&]viewUnpublished=True/i, '');
        if (text.toLowerCase().startsWith(jwPrefix) && jwValue) {
            return { type: 'JW', value: jwValue };
        }
    }

    return { type: 'CU', value: text };
}

export function makeBox(name = '', type: BoxType = 'YT', value = ''): GalleryBox {
    return { id: createId(), name, type, value, muted: true };
}

// Boxes as saved or imported (the app's own storage, a saved or exported preset, or one
// edited by hand): anything that is not a box is skipped, a missing or unknown field gets
// its default, and a box without an id gets a new one, muted.
export function readBoxes(value: unknown): GalleryBox[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value
        .filter(
            (item): item is Record<string, unknown> => typeof item === 'object' && item !== null,
        )
        .map((item) => ({
            id: typeof item.id === 'string' && item.id ? item.id : createId(),
            name: typeof item.name === 'string' ? item.name : '',
            type: toBoxType(item.type),
            value: typeof item.value === 'string' ? item.value : '',
            muted: typeof item.muted === 'boolean' ? item.muted : true,
        }));
}

// A preset's boxes as new boxes: each gets a fresh id and starts muted.
export function boxesFromPreset(value: unknown): GalleryBox[] {
    return readBoxes(value).map((box) => makeBox(box.name, box.type, box.value));
}

// A wall from imported text: a preset's JSON, or one YouTube link (or video ID) per line
// with an optional name before it ("Main hall https://youtu.be/..."). Other lines are
// skipped; an unnamed box is named by its place among the links.
export function parsePresetText(text: string): GalleryBox[] {
    try {
        return boxesFromPreset(JSON.parse(text) as unknown);
    } catch {
        return text
            .split(/\r?\n/)
            .map(parseYouTubeLine)
            .filter((box): box is GalleryBox => box !== null)
            .map((box, index) => (box.name ? box : { ...box, name: String(index + 1) }));
    }
}

function parseYouTubeLine(line: string): GalleryBox | null {
    const match = line.match(
        /\b(?:https?:\/\/)?(?:(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com)|youtu\.be)\/\S+/i,
    );
    const videoId = extractYouTubeId((match?.[0] ?? line).replace(/[),.;]+$/, ''));
    if (!youtubeIdPattern.test(videoId)) {
        return null;
    }

    return makeBox(match ? line.slice(0, match.index).trim() : '', 'YT', videoId);
}

export function serializeBoxes(boxes: GalleryBox[]): string {
    return boxes
        .map((box) =>
            [box.name, box.type, box.value]
                .map((part) => encodeURIComponent(part.split(separator).join('')))
                .join('.'),
        )
        .join(separator);
}

export function deserializeBoxes(value: string | null): GalleryBox[] {
    if (!value) {
        return [];
    }

    return value
        .split(separator)
        .filter(Boolean)
        .map((entry) => {
            const [name = '', type = 'YT', boxValue = ''] = entry.split('.');
            return makeBox(
                decodeURIComponent(name),
                toBoxType(decodeURIComponent(type)),
                decodeURIComponent(boxValue),
            );
        });
}

// The URL a box loads. Only the app's own player pages get parameters (the source to play);
// settings reach the player as commands (see box-session.ts), never through the URL, so a
// third-party player sees only its own parameters and a settings change keeps every URL.
export function getPlayerUrl(box: GalleryBox, settings: GallerySettings): string {
    const params = new URLSearchParams({ value: box.value });

    if (box.type === 'SS') {
        return new URL(`screen-share.html?${params.toString()}`, window.location.href).toString();
    }

    if (!box.value.trim()) {
        return '';
    }

    if (box.type === 'CU') {
        if (box.value.endsWith('.m3u8')) {
            return new URL(
                `m3u8-player.html?${params.toString()}`,
                window.location.href,
            ).toString();
        }
        return box.value;
    }

    if (box.type === 'LF') {
        return new URL(
            `local-file-player.html?${params.toString()}`,
            window.location.href,
        ).toString();
    }

    if (box.type === 'YT') {
        const embedParams = new URLSearchParams({
            autoplay: '1',
            enablejsapi: '1',
            iv_load_policy: '3',
            origin: youtubeEmbedOrigin,
            playsinline: '1',
            widget_referrer: youtubeEmbedOrigin,
        });
        return `https://www.youtube.com/embed/${extractYouTubeId(box.value)}?${embedParams.toString()}`;
    }

    if (box.type === 'JW') {
        const url = `${normalizeJwServerHost(settings.jwServerHost)}${box.value}`;
        const separator = url.includes('?') ? '&' : '?';
        return `${url}${separator}viewUnpublished=True`;
    }

    if (box.type === 'VC') {
        return `https://player.vdocipher.com/live?liveId=${box.value}&preview=true&autoplay=1`;
    }

    return box.value;
}

// The same URL the box loads. YouTube boxes copy
// the watch link instead: embed URLs only play when the request carries a referrer
// (the app adds one), so opened directly in a browser they fail with Error 153.
// Boxes that play through one of the app's built-in player pages copy their media URL,
// and screen shares have no URL.
export function getSourceUrl(box: GalleryBox, settings: GallerySettings): string {
    const playerUrl = getPlayerUrl(box, settings);
    if (!playerUrl || box.type === 'SS') {
        return '';
    }

    if (box.type === 'YT') {
        return `https://www.youtube.com/watch?v=${extractYouTubeId(box.value)}`;
    }

    if (playerUrl === box.value) {
        return playerUrl;
    }

    const appDirectory = new URL('.', window.location.href).href;
    if (playerUrl.startsWith(appDirectory)) {
        return box.value.trim();
    }

    return playerUrl;
}

function normalizeJwServerHost(value: string): string {
    const host = value.trim() || 'https://your.website.com/Player/Index/';
    return host.endsWith('/') ? host : `${host}/`;
}

function toBoxType(value: unknown): BoxType {
    const allowed: readonly unknown[] = ['YT', 'JW', 'VC', 'SS', 'CU', 'LF'];
    return allowed.includes(value) ? (value as BoxType) : 'YT';
}
