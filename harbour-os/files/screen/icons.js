// Built from canon/harbour-os/desktop/look.md. Thin line icons, drawn in the colour of the text.

const svg = (inside, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;

export const icons = {
  folder: svg('<path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3l1.5 1.7H13c.7 0 1.2.5 1.2 1.2v6c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/>'),
  file: svg('<path d="M3.5 2.8c0-.6.4-1 1-1h4.7l3.3 3.3v8.1c0 .6-.4 1-1 1h-7c-.6 0-1-.4-1-1z"/><path d="M9 2v3.3h3.3"/>'),
  arrow: svg('<path d="M6 4l4 4-4 4"/>', 12),
  back: svg('<path d="M10 3L5 8l5 5"/>'),
  newFile: svg('<path d="M8.5 1.8h-4c-.6 0-1 .4-1 1v10.4c0 .6.4 1 1 1h3"/><path d="M8.5 1.8l4 4v1.5"/><path d="M11.5 9.8v4.4M9.3 12h4.4"/>'),
  newFolder: svg('<path d="M7.5 13H3c-.7 0-1.2-.5-1.2-1.2V4.2C1.8 3.5 2.3 3 3 3h3l1.5 1.700H13c.7 0 1.2.5 1.2 1.200v1.6"/><path d="M11.8 9.800v4.400M9.6 12H14"/>'),
  upload: svg('<path d="M8 10.500V2.500M4.8 5.500L8 2.300l3.2 3.2"/><path d="M2.3 10.500v2c0 .7.5 1.2 1.2 1.200h9c.7 0 1.2-.5 1.2-1.200v-2"/>'),
  download: svg('<path d="M8 2.300v8M4.8 7.300L8 10.500l3.2-3.2"/><path d="M2.3 10.500v2c0 .7.5 1.2 1.2 1.200h9c.7 0 1.2-.5 1.2-1.200v-2"/>'),
  wrap: svg('<path d="M2 3.500h12M2 8h9.500a2.2 2.2 0 010 4.500H8.500M10 10.800l-1.7 1.700L10 14.200M2 12.500h3"/>'),
  rename: svg('<path d="M10.8 2.700l2.5 2.5-7.6 7.6-3.2.7.7-3.200z"/>'),
  remove: svg('<path d="M2.8 4.300h10.400M6.3 4.300V2.800h3.400v1.500M4 4.300l.6 8.700c0 .6.5 1 1 1h4.800c.5 0 1-.4 1-1l.6-8.7"/>'),
  more: svg('<circle cx="3.5" cy="8" r=".6"/><circle cx="8" cy="8" r=".6"/><circle cx="12.5" cy="8" r=".6"/>'),
  close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
};

/** The icon of the screen, for the dock. */
export const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.500C3 5.7 3.7 5 4.5 5h4.700l2.3 2.500h8c.8 0 1.5.7 1.5 1.500v8.500c0 .8-.7 1.5-1.5 1.500h-15c-.8 0-1.5-.7-1.5-1.500z"/><path d="M3 11h18"/></svg>';
