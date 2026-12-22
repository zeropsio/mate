import { formatAppDisplayName, hostedChannelLabel } from "./branding.logic";

const hostedAppChannel = import.meta.env.VITE_HOSTED_APP_CHANNEL?.trim().toLowerCase();

const HOSTED_APP_CHANNEL =
  hostedAppChannel === "latest" || hostedAppChannel === "nightly" ? hostedAppChannel : null;
const HOSTED_APP_CHANNEL_LABEL = hostedChannelLabel(HOSTED_APP_CHANNEL ?? undefined);
export const APP_BASE_NAME = "Zerops Mate";
export const APP_STAGE_LABEL = HOSTED_APP_CHANNEL_LABEL ?? (import.meta.env.DEV ? "Dev" : "Alpha");
export const APP_DISPLAY_NAME = formatAppDisplayName({
  baseName: APP_BASE_NAME,
  stageLabel: APP_STAGE_LABEL,
});
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
export const APP_COMMIT = import.meta.env.APP_COMMIT;
