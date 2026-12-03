import type { EnvironmentId } from "@t3tools/contracts";

import type { ZeropsMenuEntry } from "../ZeropsProjectMenu";

/** Setup state on a pending Mate's row. */
export interface SharedBirthRow {
  readonly line: string;
  readonly attention: boolean;
  readonly waitsOnMaker?: boolean;
}

/** The actions shared by a Mate's Settings page and its row. */
export interface MateRowActions {
  readonly setupOnly?: boolean;
  /** Whether this viewer muted it here. */
  readonly muted: boolean;
  /** Absent where there is nothing to mute — a Mate with no conversation yet. */
  readonly toggleMute?: (() => void) | undefined;
  /** Absent where it has finished nothing to mark. */
  readonly toggleUnread?: (() => void) | undefined;
  /** Stops the run it is on; absent while it rests. */
  readonly stop?: (() => void) | undefined;
  /**
   * The verbs the projects screen offers too: start or restart, register, hand over, move — and
   * delete, in Settings.
   */
  readonly entries: ReadonlyArray<ZeropsMenuEntry>;
  /** Where it acts: its update's entries are read off this environment's record, once open. */
  readonly environmentId?: EnvironmentId | undefined;
}
