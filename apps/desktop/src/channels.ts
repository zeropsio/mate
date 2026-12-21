/** The messages between the window's page (`preload.ts`) and the app. */
export const FULLSCREEN = "mate:fullscreen";
export const OPEN_SETTINGS = "mate:open-settings";
export const BADGE = "mate:badge";
export const UPDATE_READY = "mate:update-ready";
export const UPDATE_RESTART = "mate:update-restart";
/** Names our web's origin to the preload script, which gives its bridge to that origin alone. */
export const WEB_ARGUMENT = "--mate-web=";
export const VERSION_ARGUMENT = "--mate-version=";
/** The strip at the window's top that holds its buttons, in the window's own px. */
export const WINDOW_BAR = 28;
