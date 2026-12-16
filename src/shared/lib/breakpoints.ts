export const TABLET_MIN_WIDTH = 768;
export const DESKTOP_MIN_WIDTH = 1144;
export const PHONE_MAX_WIDTH = TABLET_MIN_WIDTH - 1;
export const TABLET_MAX_WIDTH = DESKTOP_MIN_WIDTH - 1;

export const PHONE_ONLY_QUERY = `(max-width: ${String(PHONE_MAX_WIDTH)}px)`;
