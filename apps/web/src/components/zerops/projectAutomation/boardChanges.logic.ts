import {
  changeLineTone,
  changeNextWords,
  changeStatus,
  flowStandingLine,
  readerMoveWords,
  type ChangePlacement,
  type ChangeStandingLine,
  type ChangeStatus,
  type FlowPullRequest,
  type ReleaseStanding,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { readerMove, taskChangeStanding } from "@t3tools/client-runtime/zerops/standingTable";

import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  readonly who: string;
  /** Its number as every lane says it: "#8". */
  readonly numberLabel: string;
  /** HQ's production position for a merged change. */
  readonly release?: ReleaseStanding;
  readonly status: ChangeStatus;
  /** The next move HQ names, where the status has not already said it. */
  readonly next: string | undefined;
  /** What the reader does next on it (`readerMove`), after where it stands: "Merge it". */
  readonly move?: string;
  /** The reader's one press, in the box only: outside it the move is someone else's. */
  readonly button: ChangeStandingLine["button"];
  /**
   * Where it stands needs attention, as the words it says do (`changeLineTone`): a conflict, a
   * failed build or checks, a dropped base; never a quiet state the reader is asked about.
   */
  readonly stuck: boolean;
}

export interface BoardMergedChange extends BoardChangeRow {
  readonly release: ReleaseStanding;
}

export type BoardChangeMateOf = (projectId: string) =>
  | {
      readonly name: string;
      readonly tint?: MateTintId | undefined;
      readonly shape?: MateShapeId | undefined;
      readonly mine?: boolean | undefined;
      /** An automated Mate: its rows name it, not a person. */
      readonly automated?: boolean | undefined;
      readonly previews?: ChangePlacement["previews"];
    }
  | undefined;

/**
 * The application's changes as this reader's Board lists them, once HQ's standing of every open
 * one is read: the ones that ask the reader (`waiting`, the Board's box), open Drafts in
 * `inProgress` and accepted changes in `inReview`, newest first in each. A change merged
 * or dropped is in neither. Merged changes carry their production position for the ended lanes.
 */
export function overviewSections(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateOf?: BoardChangeMateOf;
  readonly reader: Omit<StandingReader, "mateName">;
  readonly releaseOf?: (pull: FlowPullRequest) => ReleaseStanding | undefined;
  readonly ladder?: ChangePlacement["ladder"];
}) {
  const active = (input.changes ?? []).filter(
    (pull) => !pull.merged && (pull.heldBy === undefined || pull.acceptedVersion !== undefined),
  );
  const read = active.flatMap((pull) => {
    const mate = input.mateOf?.(pull.mateProjectId);
    const reader = {
      ...input.reader,
      mateName: mate?.name ?? "Its Mate",
    };
    const line = flowStandingLine(pull, reader, { previews: mate?.previews });
    return line === undefined || pull.standing === undefined
      ? []
      : [{ pull, standing: pull.standing, line, mate, reader }];
  });
  const waiting: BoardChangeRow[] = [];
  const open: BoardChangeRow[] = [];
  const drafts: BoardChangeRow[] = [];
  if (read.length === active.length) {
    read.sort(
      ({ pull: left }, { pull: right }) =>
        (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
    );
    for (const {
      pull,
      standing: { change },
      line,
      mate,
      reader,
    } of read) {
      if (change?.kind === "dropped" || change?.kind === "merged") continue;
      const standing = taskChangeStanding(pull);
      if (standing === undefined) continue;
      const asks = line.tone === "asks";
      const author = pull.authorUserId ?? undefined;
      const who =
        mate?.automated === true
          ? mate.name
          : mate?.mine === true || (author !== undefined && author === reader.userId)
            ? "You"
            : ((author === undefined ? undefined : reader.person(author)) ?? reader.mateName);
      const move = readerMove(pull, reader.userId);
      const row: BoardChangeRow = {
        pull,
        who,
        numberLabel: `#${pull.number}`,
        status: line.status,
        next:
          asks ||
          (line.phraseKey === "mergeable" &&
            (line.status.place === "preview" || line.status.previewNote === undefined) &&
            pull.next?.move === "merge")
            ? undefined
            : changeNextWords({ repo: pull.repository, next: pull.next }, reader, who),
        button: asks ? line.button : undefined,
        stuck: changeLineTone(line) === "attention",
        // Mid-sentence, a Mate not read yet is "its Mate": "Ask its Mate to merge main into it".
        ...(move === undefined ? {} : { move: readerMoveWords(move, mate?.name ?? "its Mate") }),
      };
      if (asks) waiting.push(row);
      else if (standing === "accepted") open.push(row);
      else drafts.push(row);
    }
  }
  const merged: BoardMergedChange[] = (input.changes ?? []).flatMap((pull) => {
    if (!pull.merged) return [];
    const release = input.releaseOf?.(pull);
    if (release === undefined) return [];
    return [
      {
        pull,
        who: input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate",
        numberLabel: `#${pull.number}`,
        status: changeStatus(
          {
            repo: pull.repository,
            number: pull.number,
            title: pull.title,
            state: "merged",
            release,
          },
          undefined,
          { ladder: input.ladder },
        ),
        next: undefined,
        button: undefined,
        stuck: false,
        release,
      },
    ];
  });
  return { waiting, inProgress: drafts, inReview: open, merged };
}

export type BoardChangeOverview = ReturnType<typeof overviewSections>;
