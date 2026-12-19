/**
 * The Daily backup's words: what a Mate's server answers of its backup (zerops/mateBackup.ts),
 * drawn as the row's line on the Mate's page and as the notice its conversation shows while a
 * lost disk's backup waits to be read and once after it came back.
 *
 * @module settingsNext/mates/mateBackup.logic
 */
import { clockWords, type HourClock } from "@t3tools/shared/dateWords";

/** Why the last copy did not go, as the server and zcp name it. */
export type MateBackupFailure =
  | { readonly kind: "grow-failed"; readonly targetGb: number }
  | { readonly kind: "over-limit"; readonly neededGb: number }
  | { readonly kind: "unreachable" }
  | { readonly kind: "no-room" };

/** Why a lost disk's backup cannot be read yet. */
export type MateBackupWait = "unreachable" | "newer";

/** The backup's one state, as the Mate's server answers it. */
export type MateBackupStatus =
  | { readonly kind: "first" }
  | { readonly kind: "taken"; readonly at: string; readonly bytes: number }
  | {
      readonly kind: "failed";
      readonly lastAt: string | null;
      readonly why: MateBackupFailure;
      readonly retryAt: string;
    }
  /** The disk was lost and its backup cannot be read yet: the Mate takes no message meanwhile. */
  | { readonly kind: "waiting"; readonly why: MateBackupWait };

export interface MateBackupLine {
  readonly words: string;
  readonly tone: "muted" | "failed";
}

const megabytes = (bytes: number) =>
  bytes < 1_000_000 ? "under 1 MB" : `${Math.round(bytes / 1_000_000)} MB`;

const failureWords = (why: MateBackupFailure): string => {
  switch (why.kind) {
    case "grow-failed":
      return `storage could not grow to ${why.targetGb} GB`;
    case "over-limit":
      return `it needs ${why.neededGb} GB, over the 100 GB storage limit`;
    case "unreachable":
      return "storage did not answer";
    case "no-room":
      return "no room on its disk to prepare the copy";
  }
};

/** Why the conversations are not back yet, in the person's words. */
export const waitWords = (why: MateBackupWait): string =>
  why === "unreachable"
    ? "its backup storage is not answering"
    : "its backup was made by a newer Mate version: update it to read the backup";

/**
 * The row's line: a lost disk's backup waiting says why; off says what a lost disk then costs; on
 * says the last copy, or the failure beside the last good copy with its next try.
 */
export function mateBackupLine(
  on: boolean,
  status: MateBackupStatus | undefined,
  clock: HourClock,
  timeZone?: string,
): MateBackupLine {
  const when = (iso: string) => clockWords(iso, "dayTime", clock, timeZone);
  if (status?.kind === "waiting")
    return { words: `Conversations not back yet: ${waitWords(status.why)}`, tone: "failed" };
  if (!on) return { words: "Off: if its disk is lost, every conversation is lost", tone: "muted" };
  if (status === undefined)
    return { words: "A copy each day in its project, so a lost disk comes back", tone: "muted" };
  switch (status.kind) {
    case "first":
      return { words: "On: the first copy goes in a minute", tone: "muted" };
    case "taken":
      return {
        words: `Last copy ${when(status.at)} · ${megabytes(status.bytes)} · the 3 latest kept`,
        tone: "muted",
      };
    case "failed":
      return {
        words: `${status.lastAt === null ? "No copy yet" : `Last copy ${when(status.lastAt)}`} · the next failed: ${failureWords(status.why)} · trying again ${when(status.retryAt)}`,
        tone: "failed",
      };
  }
}

/** The one notice a conversation shows once its Mate came back on its backup. */
export function restoredWords(copyAt: string, clock: HourClock, timeZone?: string): string {
  return `Restored from the copy of ${clockWords(copyAt, "dayTime", clock, timeZone)}. What was written after it is gone, and nothing was sent again. Sign in to your agents again to go on.`;
}
