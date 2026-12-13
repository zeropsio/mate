import { MATE_UPDATE_DRAIN_MINUTES } from "@t3tools/shared/mateAutoUpdatePolicy";

import type { ConfirmAsk } from "../confirmDialog";

/**
 * The version an update goes to where no check could name it: the update installs the newest
 * there is, so a version an older check knew would be a version it may not install.
 */
export const NEWEST_MATE_VERSION = "the newest version";

/**
 * What the app's confirm dialog asks before an update: the Mate and the
 * version, and what the update does with its work, said before the click.
 * The update waits until the Mate's work is done, up to the drain's deadline,
 * and past it does not happen (`drainMateUpdate`); it never stops the work.
 * `latest` is the version a
 * check just found; null where none could say (`NEWEST_MATE_VERSION`).
 */
export function mateUpdateQuestion(
  mateName: string | undefined,
  latest: string | null,
  /** Only a container restart gets the Mate current; `zcp` is the version it installs. */
  restart?: { readonly zcp?: string | undefined },
  /** The organisation holds automatic updates: this Update installs past its hold, once. */
  held?: boolean,
): ConfirmAsk {
  const who = mateName ?? "It";
  const name = mateName ?? "this Mate";
  const target =
    restart?.zcp === undefined
      ? (latest ?? NEWEST_MATE_VERSION)
      : latest === null
        ? `Zerops Control Plane ${restart.zcp}`
        : `${latest} and Zerops Control Plane ${restart.zcp}`;
  const how =
    restart === undefined
      ? "then restarts on the new version, which takes about a minute"
      : "then its container restarts to install it, which takes a few minutes";
  return {
    title: `Update ${name} to ${target}?`,
    description: `${held ? `Your organisation holds automatic updates; this updates ${name} anyway, this once. ` : ""}${who} finishes the work it's doing first, its helpers' too, ${how}. Its conversations stay. If that work isn't done within ${MATE_UPDATE_DRAIN_MINUTES} minutes, ${mateName ?? "it"} doesn't update and keeps working.`,
    confirm: held ? "Update anyway" : "Update",
    tone: "primary",
  };
}
