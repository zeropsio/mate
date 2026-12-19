/**
 * The Daily backup row's words: what a Mate's server answers of its backup (zerops/mateBackup.ts
 * keeps it in `backup-state.json` and `backup-pending.json`), drawn as one line and its tone.
 *
 * @module settingsNext/mates/mateBackup.logic
 */
import { clockWords, type HourClock } from "@t3tools/shared/dateWords";

/** Why the last upload did not go, as zcp names it (zcp mate backup put). */
export type MateBackupFailure =
  | { readonly kind: "grow-failed"; readonly targetGb: number }
  | { readonly kind: "over-limit"; readonly neededGb: number }
  | { readonly kind: "unreachable" };

/** The backup's one state, as the Mate's server answers it. */
export type MateBackupStatus =
  | { readonly kind: "first" }
  | {
      readonly kind: "taken";
      readonly at: string;
      readonly bytes: number;
      readonly quotaGb: number;
    }
  | { readonly kind: "failed"; readonly lastAt: string | null; readonly why: MateBackupFailure }
  /** The disk was lost and the bucket did not answer at the start: the Mate runs fresh and waits. */
  | { readonly kind: "restore-waits"; readonly since: string };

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
  }
};

/**
 * The row's line: off says what a lost disk does; on says the last copy, or the failure beside the
 * last good copy, or that a restore waits; its times on the person's clock.
 */
export function mateBackupLine(
  on: boolean,
  status: MateBackupStatus | undefined,
  clock: HourClock,
  timeZone?: string,
): MateBackupLine {
  const when = (iso: string) => clockWords(iso, "dayTime", clock, timeZone);
  if (status?.kind === "restore-waits")
    return {
      words:
        "A backup is waiting to be read: this Mate started fresh and saves nothing until it is read",
      tone: "failed",
    };
  if (!on) return { words: "Off: a lost disk starts fresh", tone: "muted" };
  if (status === undefined)
    return { words: "A copy each day in its project, so a lost disk comes back", tone: "muted" };
  switch (status.kind) {
    case "first":
      return { words: "On: the first copy goes in a few minutes", tone: "muted" };
    case "taken":
      return {
        words: `Last copy ${when(status.at)} · ${megabytes(status.bytes)} · 3 days kept · storage ${status.quotaGb} GB, grows as needed`,
        tone: "muted",
      };
    case "failed":
      return {
        words: `${status.lastAt === null ? "No copy yet" : `Last copy ${when(status.lastAt)}`} · the next one failed: ${failureWords(status.why)}, trying again in an hour`,
        tone: "failed",
      };
  }
}
