import {
  changeWorkKey,
  workReleaseStanding,
  type ReleaseStanding,
} from "@t3tools/client-runtime/data";
import { workAskLabel } from "~/zerops/waiting.logic";
import { workSection } from "../board/taskLife.logic";
import { workRungTone, type WorkRungTone } from "@t3tools/client-runtime/zerops/work/workLadder";
import {
  changeHolder,
  changeNextWords,
  changeWorkStatus,
  flowStandingLine,
  flowWorkStep,
  type ChangeHolder,
  type ChangePlacement,
  type ChangeStandingLine,
  type ChangeStatus,
  type FlowPullRequest,
  type StandingReader,
  type WorkState,
} from "@t3tools/client-runtime/zerops";

import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";

export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  /** The Work section HQ stands it in, the box aside. */
  readonly state: WorkState;
  /** Who holds its move now (`changeHolder`): its row's lead. */
  readonly holder: ChangeHolder;
  readonly who: string;
  /** Its number as every lane says it: "#8". */
  readonly numberLabel: string;
  readonly status: ChangeStatus;
  /** The next move HQ names, where the status has not already said it. */
  readonly next: string | undefined;
  readonly move?: string;
  /** The reader's one press, in the box only: outside it the move is someone else's. */
  readonly button: ChangeStandingLine["button"];
  /**
   * Where its Work stands, as every surface of a change inks it (`workRungTone`): failed (it
   * conflicts with main, its checks or a build failed), the reader's turn, busy, or quiet.
   */
  readonly tone: WorkRungTone;
}

interface LandedBoardRow extends BoardChangeRow {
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
  readonly ladder?: ChangePlacement["ladder"];
  readonly workAsks?: ReadonlyMap<string, HqWorkAsk>;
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
    return line === undefined || pull.standing === undefined ? [] : [{ pull, line, mate, reader }];
  });
  const waiting: BoardChangeRow[] = [];
  const open: BoardChangeRow[] = [];
  const drafts: BoardChangeRow[] = [];
  if (read.length === active.length) {
    read.sort(
      ({ pull: left }, { pull: right }) =>
        (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
    );
    for (const { pull, line, mate, reader } of read) {
      const { step } = line;
      if (step.state === "ended" || step.state === "merged" || step.state === "live") continue;
      const ask = input.workAsks?.get(changeWorkKey(pull.repository, pull.number));
      const asks = ask !== undefined;
      const author = pull.authorUserId ?? undefined;
      const who =
        mate?.automated === true
          ? mate.name
          : mate?.mine === true || (author !== undefined && author === reader.userId)
            ? "You"
            : ((author === undefined ? undefined : reader.person(author)) ?? reader.mateName);
      const row: BoardChangeRow = {
        pull,
        state: workSection(step),
        holder: changeHolder({ next: pull.next, state: step.state }, reader, asks),
        who,
        numberLabel: `#${pull.number}`,
        status: line.status,
        next:
          asks ||
          (pull.standing?.change?.kind === "mergeable" &&
            (line.status.place === "preview" || line.status.previewNote === undefined) &&
            pull.next?.move === "merge")
            ? undefined
            : changeNextWords({ repo: pull.repository, next: pull.next }, reader, who),
        button: asks ? line.button : undefined,
        tone: workRungTone(step),
        ...(ask === undefined ? {} : { move: workAskLabel(ask.kind, mate?.name ?? "its Mate") }),
      };
      if (asks) waiting.push(row);
      else if (step.state === "checked") open.push(row);
      else drafts.push(row);
    }
  }
  const merged: LandedBoardRow[] = (input.changes ?? []).flatMap((pull) => {
    if (!pull.merged) return [];
    const release = workReleaseStanding(pull.work);
    if (release === undefined) return [];
    return [
      {
        pull,
        state: "merged" as const,
        holder: { kind: "nobody" } as const,
        who: input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate",
        numberLabel: `#${pull.number}`,
        status: changeWorkStatus(
          {
            repo: pull.repository,
            number: pull.number,
            title: pull.title,
            state: "merged",
            standing: pull.standing,
            work: pull.work,
          },
          undefined,
          { ladder: input.ladder },
        ),
        next: undefined,
        button: undefined,
        tone: workRungTone(flowWorkStep(pull)),
        release,
      },
    ];
  });
  return { waiting, inProgress: drafts, inReview: open, merged };
}

export type BoardChangeOverview = ReturnType<typeof overviewSections>;
