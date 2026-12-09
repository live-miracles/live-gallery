export type IconName =
    | 'bell'
    | 'bell-off'
    | 'check'
    | 'circle-alert'
    | 'clipboard'
    | 'copy'
    | 'file-play'
    | 'globe'
    | 'grip'
    | 'headphones'
    | 'maximize'
    | 'minimize'
    | 'pencil'
    | 'plus'
    | 'refresh'
    | 'screen-share'
    | 'shield-play'
    | 'speaker-mono'
    | 'speaker-stereo'
    | 'trash'
    | 'volume-2'
    | 'volume-x'
    | 'x'
    | 'youtube'
    | 'jw';

const paths: Record<IconName, string> = {
    bell: '<path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />',
    'bell-off':
        '<path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /><path d="M17 17H3c0-2 3-2 3-9a6 6 0 0 1 .4-2.2" /><path d="M11 3.1A6 6 0 0 1 18 8c0 1.7.2 3 .5 4" /><path d="M2 2l20 20" />',
    check: '<path d="M20 6 9 17l-5-5" />',
    'circle-alert': '<circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" />',
    clipboard:
        '<rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />',
    'file-play':
        '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="m10 11 5 3-5 3Z" />',
    globe: '<circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" />',
    jw: '<rect width="20" height="16" x="2" y="4" rx="3" /><text x="12" y="15.5" text-anchor="middle" font-size="8.5" font-weight="800" font-family="Inter, sans-serif" fill="currentColor" stroke="none">JW</text>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
    grip: '<circle cx="9" cy="5" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="9" cy="19" r="1" /><circle cx="15" cy="5" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="19" r="1" />',
    headphones:
        '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />',
    maximize:
        '<path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M21 16v3a2 2 0 0 1-2 2h-3" /><path d="M3 16v3a2 2 0 0 0 2 2h3" />',
    minimize:
        '<path d="M8 3v3a2 2 0 0 1-2 2H3" /><path d="M21 8h-3a2 2 0 0 1-2-2V3" /><path d="M3 16h3a2 2 0 0 1 2 2v3" /><path d="M16 21v-3a2 2 0 0 1 2-2h3" />',
    pencil: '<path d="M21.2 6.8 17.2 2.8a2 2 0 0 0-2.8 0L3 14.2V21h6.8L21.2 9.6a2 2 0 0 0 0-2.8Z" /><path d="m14 4 6 6" />',
    plus: '<path d="M12 5v14" /><path d="M5 12h14" />',
    refresh:
        '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" /><path d="M3 21v-5h5" /><path d="M3 12A9 9 0 0 1 18.5 5.8L21 8" /><path d="M21 3v5h-5" />',
    'screen-share':
        '<path d="M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3" /><path d="M8 21h8" /><path d="M12 17v4" /><path d="m17 8 5-5" /><path d="M17 3h5v5" />',
    'shield-play':
        '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1Z" /><path d="m10 9 5 3-5 3Z" />',
    'speaker-mono':
        '<rect x="6" y="2" width="12" height="20" rx="2" /><circle cx="12" cy="14" r="4" /><circle cx="12" cy="6.5" r="1" />',
    'speaker-stereo':
        '<rect x="1.5" y="4" width="9" height="16" rx="1.5" /><circle cx="6" cy="14" r="2.5" /><circle cx="6" cy="8" r="0.75" /><rect x="13.5" y="4" width="9" height="16" rx="1.5" /><circle cx="18" cy="14" r="2.5" /><circle cx="18" cy="8" r="0.75" />',
    trash: '<path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" />',
    'volume-2':
        '<path d="M11 5 6 9H2v6h4l5 4Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" />',
    'volume-x': '<path d="M11 5 6 9H2v6h4l5 4Z" /><path d="m22 9-6 6" /><path d="m16 9 6 6" />',
    x: '<path d="M18 6 6 18" /><path d="m6 6 12 12" />',
    youtube:
        '<path d="M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17" /><path d="m10 15 5-3-5-3Z" />',
};

export function icon(name: IconName, className = 'h-3.5 w-3.5'): string {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" class="${className}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
