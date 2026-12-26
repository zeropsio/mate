import {
  changeWorkKey,
  workReleaseStanding,
  type AppWorkRow,
  type ReleaseStanding,
} from "@t3tools/client-runtime/data";
import type { WorkRungTone } from "@t3tools/client-runtime/zerops/work/workLadder";
import { inMatesHands } from "@t3tools/client-runtime/zerops/work/changeNow";
import { withWorkBuilds } from "@t3tools/client-runtime/zerops/work/workStep";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  changeNextWords,
  changeWorkStatus,
  flowStandingLine,
  markedLine,
  type ChangePlacement,
  type ChangeStandingLine,
  type ChangeStatus,
  type FlowPullRequest,
  type StandingReader,
  type WorkState,
  unnamedStandingReader,
} from "@t3tools/client-runtime/zerops";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { workByline, type ChangeByline } from "@t3tools/client-runtime/zerops/work/changeByline";
import type { ChangeFold, DraftMark } from "@t3tools/client-runtime/data/projections/work";
import type { ProcessWho } from "@t3tools/client-runtime/zerops/work/processSteps";

import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";

/** Its line's holder (`changeWorkPeople`) as a row's lead draws them: the reader as "you". */
export function changeRowHolder(
  holder: ProcessWho,
  reader: { readonly userId?: string | undefined },
): BoardChangeRow["holder"] {
  switch (holder.kind) {
    case "mate":
      return holder;
    case "role":
      return { kind: "nobody", words: `Waits for ${holder.words}` };
    case "person": {
      const { id, name } = holder.person;
      return { kind: "person", userId: id, name: id === reader.userId ? "you" : name };
    }
  }
}

export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  /** Its Work title (`workTitleOf`), which its row is titled by. */
  readonly title: string;
  /** The Work section HQ stands it in: the lane it stands in. */
  readonly state: WorkState;
  /**
   * Who holds its move now, its row's lead: a person (the reader, `name` "you"), its Mate, or
   * nobody — work that merged, went live or ended, or a move a role holds (`words`).
   */
  readonly holder:
    | { readonly kind: "person"; readonly userId: string; readonly name: string }
    | { readonly kind: "mate" }
    | { readonly kind: "nobody"; readonly words?: string };
  readonly who: string;
  /** Who does or did it, its Mate, and who accepted or merged it (`workByline`). */
  readonly byline: ChangeByline;
  /** Its number as every lane says it: "#8". */
  readonly numberLabel: string;
  readonly status: ChangeStatus;
  /** The next move HQ names, where the status has not already said it. */
  readonly next: string | undefined;
  readonly waitsOnAuthor?: string | undefined;
  /** HQ's Work ask of the reader: their row ends in the act it needs (`workNeedWord`). */
  readonly need?: HqWorkAsk["kind"];
  /** The reader's one press, where the move is theirs: their row says what it asks. */
  readonly button: ChangeStandingLine["button"];
  /** The press that asks somebody for its merge, where it waits for whoever may (`askToMerge`). */
  readonly askToMerge?: string | undefined;
  /**
   * Where its Work stands: an open Draft as its card stands it (its mark's rung),
   * a merged change as its card stands its step (`stepInks`): failed, the reader's turn, busy, or quiet.
   */
  readonly tone: WorkRungTone;
}

interface LandedBoardRow extends BoardChangeRow {
  readonly release: ReleaseStanding;
}

/** HQ's `app-work` rows by Work key (`changeWorkKey`), as far as the open application holds them. */
export type WorkRows = ReadonlyMap<string, Pick<AppWorkRow, "busy" | "failed">>;

export type BoardChangeMateOf = (projectId: string) =>
  | {
      readonly name: string;
      readonly tint?: MateTintId | undefined;
      readonly shape?: MateShapeId | undefined;
      readonly mine?: boolean | undefined;
      /** An automated Mate: its rows name it, not a person. */
      readonly automated?: boolean | undefined;
    }
  | undefined;

/**
 * The application's changes as this reader's Board lists them, once HQ's standing of every open
 * one is read: open Drafts in `inProgress` and accepted changes in `inReview`, newest first in
 * each, the ones that ask the reader among them. A change merged or dropped is in neither, nor is
 * an open change HQ's Work does not list (`listed`): a Draft another Draft holds moves with its
 * holder. Merged changes
 * carry their production position for the ended lanes, where their Stage or release build stands
 * by their `app-work` row (`workRows`), and HQ's ask of the reader. Changes HQ stands dropped are
 * `dropped`, for the lane of work that stopped, but for one folded into another Draft (`folds`),
 * whose work goes on in that one.
 */
export function overviewSections(input: {
  /** Each with where its open copy runs, by its runs (`appChangeCopies`). */
  readonly changes:
    | ReadonlyArray<FlowPullRequest & { readonly copyAt?: "draft" | "preview" | undefined }>
    | undefined;
  readonly mateOf?: BoardChangeMateOf;
  readonly reader: Omit<StandingReader, "mateName">;
  readonly ladder?: ChangePlacement["ladder"];
  readonly workAsks?: ReadonlyMap<string, HqWorkAsk>;
  readonly workRows?: WorkRows;
  /** HQ's open Work keys (`app-work` Drafts and Pull requests); none where HQ's Work is unread. */
  readonly listed?: ReadonlySet<string> | undefined;
  /** Where each open Draft's card stands (`draftMarks`), by Work key: its row's ink and turn. */
  readonly marks?: Readonly<Record<string, DraftMark>> | undefined;
  /**
   * The application's changes whose work went into another (`appChangeFolds`, folded or carried by
   * its landing): each moves with that change, no lane of its own.
   */
  readonly folds?: Readonly<Record<number, ChangeFold>> | undefined;
}) {
  const active = (input.changes ?? []).flatMap((pull) => {
    if (pull.merged) return [];
    const key = changeWorkKey(pull.number);
    return input.listed === undefined || input.listed.has(key) ? [{ pull, key }] : [];
  });
  const read = active.flatMap(({ pull, key }) => {
    const mate = input.mateOf?.(pull.mateProjectId);
    const reader = {
      ...input.reader,
      mateName: mate?.name ?? "Its Mate",
    };
    const line = flowStandingLine(pull, reader);
    return line === undefined || pull.standing === undefined
      ? []
      : [{ pull, key, line, mate, reader }];
  });
  const open: BoardChangeRow[] = [];
  const drafts: BoardChangeRow[] = [];
  if (read.length === active.length) {
    read.sort(
      ({ pull: left }, { pull: right }) =>
        (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
    );
    for (const { pull, key, line: told, mate, reader } of read) {
      const { step } = told;
      // Its lane is HQ's Work state: an open change stands in making or checked, and one whose Work
      // HQ has not said stands in no lane, never in Drafts by default.
      if (step.state !== "making" && step.state !== "checked") continue;
      // Its row stands as its card does (`draftMark`): its stop, its word, and failed only where the
      // card stands failed.
      const mark = input.marks?.[key];
      const line = markedLine(told, mark);
      const state = mark?.stop === 1 ? "making" : mark?.stop === 2 ? "checked" : step.state;
      const ask = input.workAsks?.get(key);
      const asks = ask !== undefined;
      const author = pull.authorUserId ?? undefined;
      const authorName = author === undefined ? undefined : reader.person(author);
      const waitsOnAuthor =
        author !== undefined &&
        author !== reader.userId &&
        (pull.next?.move === "accept" ||
          pull.next?.move === "accept-merge" ||
          pull.next?.move === "merge")
          ? WORK_CARD_WORDS.waitsOn(authorName ?? "the author")
          : undefined;
      const who =
        mate?.automated === true
          ? mate.name
          : author === undefined
            ? mate?.mine === true
              ? "You"
              : reader.mateName
            : author === reader.userId
              ? "You"
              : (authorName ?? "The author");
      // A change its Mate or a crew's run is at work on is theirs, in the card's word, with no press,
      // until it stops, in the lane where its card stands it: a Draft, or a checked change while its
      // Mate repairs it.
      if (mark !== undefined && inMatesHands(mark.now)) {
        (state === "making" ? drafts : open).push({
          pull,
          title: changeWorkTitle(pull),
          state,
          holder: { kind: "mate" },
          who,
          byline: workByline(pull, reader),
          numberLabel: `#${pull.number}`,
          status: { ...line.status, kind: "building" },
          waitsOnAuthor: undefined,
          next: undefined,
          button: undefined,
          tone: mark.rung,
        });
        continue;
      }
      const row: BoardChangeRow = {
        pull,
        title: changeWorkTitle(pull),
        state,
        holder: changeRowHolder(line.people.holder, reader),
        who,
        byline: workByline(pull, reader),
        numberLabel: `#${pull.number}`,
        status: line.status,
        waitsOnAuthor,
        next:
          asks ||
          (pull.standing?.change?.kind === "mergeable" &&
            (line.status.place === "preview" || line.status.previewNote === undefined) &&
            pull.next?.move === "merge")
            ? undefined
            : changeNextWords({ next: pull.next }, reader, who),
        button: asks ? line.button : undefined,
        ...(line.askToMerge === undefined ? {} : { askToMerge: line.askToMerge }),
        tone: mark?.rung ?? "unknown",
        ...(ask === undefined ? {} : { need: ask.kind }),
      };
      if (state === "checked") open.push(row);
      else drafts.push(row);
    }
  }
  // Ended changes: merged ones with their production position, and dropped ones, as their Work's
  // step stands them. A change whose work went into another (folded, or carried by its landing) is
  // that change's part: never an ended change of its own, never dropped.
  const ended = (input.changes ?? []).flatMap((pull) => {
    if (input.folds?.[pull.number] !== undefined) return [];
    const release = pull.merged ? workReleaseStanding(pull.work) : undefined;
    if (pull.merged && release === undefined) return [];
    const key = changeWorkKey(pull.number);
    const work = withWorkBuilds(pull.work, input.workRows?.get(key));
    const status = changeWorkStatus(
      pull.merged
        ? {
            number: pull.number,
            title: pull.title,
            state: "merged",
            standing: pull.standing,
            work,
          }
        : { ...pull, work },
      unnamedStandingReader,
      { ladder: input.ladder },
    );
    if (release === undefined && status.step.cell !== "C12") return [];
    const ask = input.workAsks?.get(key);
    const mateName = input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate";
    const row: BoardChangeRow = {
      pull,
      title: changeWorkTitle(pull),
      state: release === undefined ? "ended" : "merged",
      holder: { kind: "nobody" },
      who: mateName,
      byline: workByline(pull, { ...input.reader, mateName }),
      numberLabel: `#${pull.number}`,
      status,
      next: undefined,
      button: undefined,
      tone: status.rung,
      ...(ask === undefined ? {} : { need: ask.kind }),
    };
    return [{ row, release }];
  });
  const merged: LandedBoardRow[] = ended.flatMap(({ row, release }) =>
    release === undefined ? [] : [{ ...row, release }],
  );
  const dropped = ended.flatMap(({ row, release }) => (release === undefined ? [row] : []));
  return { inProgress: drafts, inReview: open, merged, dropped };
}

export type BoardChangeOverview = ReturnType<typeof overviewSections>;
