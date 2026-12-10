/**
 * The Board's change rows (docs/architecture/project-board.md §2): each of an application's open
 * changes in the lane its Work stands in, with its named state, and each merged one with where it
 * stands in production, from HQ's standing of each. The work door's `boardChanges` reads those
 * facts from their owners.
 */
import { changeWorkKey, type HqWorkAsk } from "@t3tools/shared/hqWork";

import { changeWorkStatus, type ChangePlacement } from "../../../zerops/changeStatus.ts";
import { flowStandingLine } from "../../../zerops/mateNextStep.ts";
import type { FlowPullRequest } from "../../../zerops/projectFlow.ts";
import { unnamedStandingReader, type StandingReader } from "../../../zerops/standingReader.ts";
import type { ProcessWho } from "../../../zerops/work/processSteps.ts";
import { changeRowState, rowStateView } from "../../../zerops/work/rowState.ts";
import { changeWorkTitle } from "../../../zerops/work/workTitle.ts";
import { withWorkBuilds } from "../../../zerops/work/workStep.ts";
import { workReleaseStanding, type WorkRows } from "../appWork.ts";
import { workNotInProduction } from "../stageStanding.ts";
import type { BoardChangeRow, BoardChanges, DraftMark, LandedChangeRow } from "./index.ts";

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

/** A change's Mate as its row names it: by name, the reader's own, or automated. */
export type BoardChangeMates = (projectId: string) =>
  | {
      readonly name: string;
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
 * holder. Merged changes carry their production position for the ended lanes, where their Stage or
 * release build stands by their `app-work` row (`workRows`), and HQ's ask of the reader.
 */
export function boardChangesOf(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateOf?: BoardChangeMates;
  readonly reader: Omit<StandingReader, "mateName">;
  readonly ladder?: ChangePlacement["ladder"];
  readonly workAsks?: ReadonlyMap<string, HqWorkAsk>;
  readonly workRows?: WorkRows;
  /** HQ's open Work keys (`app-work` In progress and In review); none where HQ's Work is unread. */
  readonly listed?: ReadonlySet<string> | undefined;
  /** Where each open Draft's card stands (`draftMarks`), by Work key: its row's ink and turn. */
  readonly marks?: Readonly<Record<string, DraftMark>> | undefined;
}): BoardChanges {
  const active = (input.changes ?? []).flatMap((pull) => {
    if (pull.merged) return [];
    const key = changeWorkKey(pull.repository, pull.number);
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
    for (const { pull, key, line, mate, reader } of read) {
      const { step } = line;
      // Its lane is HQ's Work state: an open change stands in making or checked, and one whose Work
      // HQ has not said stands in no lane, never In progress by default.
      if (step.state !== "making" && step.state !== "checked") continue;
      const ask = input.workAsks?.get(key);
      const asks = ask !== undefined;
      const author = pull.authorUserId ?? undefined;
      const authorName = author === undefined ? undefined : reader.person(author);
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
      // Its row stands as its card does (`draftMark`): failed only where the card stands failed.
      const mark = input.marks?.[key];
      // A Draft its Mate is at work on is its Mate's, in the card's word, with no press, until it
      // stops.
      const changing = step.state === "making" && mark?.atWork === true ? mark : undefined;
      if (changing?.word !== undefined) {
        const word = changing.word;
        const working = { s: "working" } as const;
        drafts.push({
          pull,
          title: changeWorkTitle(pull),
          state: step.state,
          holder: { kind: "mate" },
          who,
          numberLabel: `#${pull.number}`,
          status: {
            ...line.status,
            kind: "building",
            word,
            summary: word,
            sentence: `"${changeWorkTitle(pull)}" · ${word}`,
          },
          rowState: working,
          view: rowStateView(working, reader.userId),
          button: undefined,
          tone: changing.rung,
        });
        continue;
      }
      const named = changeRowState(
        line,
        pull.standing,
        {
          may: pull.may,
          ...(pull.work?.acceptedBy === undefined ? {} : { acceptedBy: pull.work.acceptedBy }),
        },
        reader,
      );
      const row: BoardChangeRow = {
        pull,
        title: changeWorkTitle(pull),
        state: step.state,
        holder: changeRowHolder(line.people.holder, reader),
        who,
        numberLabel: `#${pull.number}`,
        status: line.status,
        rowState: named,
        view: rowStateView(named, reader.userId),
        button: asks ? line.button : undefined,
        tone: mark?.rung ?? "unknown",
        ...(ask === undefined ? {} : { need: ask.kind }),
      };
      if (step.state === "checked") open.push(row);
      else drafts.push(row);
    }
  }
  const merged: LandedChangeRow[] = (input.changes ?? []).flatMap((pull) => {
    if (!pull.merged) return [];
    const release = workReleaseStanding(pull.work);
    if (release === undefined) return [];
    const key = changeWorkKey(pull.repository, pull.number);
    const work = withWorkBuilds(pull.work, input.workRows?.get(key));
    const ask = input.workAsks?.get(key);
    // A change in a part Production does not run stands there for good: its row says so.
    const named = workNotInProduction({ work }) ? ({ s: "notProduction" } as const) : undefined;
    const status = changeWorkStatus(
      {
        repo: pull.repository,
        number: pull.number,
        title: pull.title,
        state: "merged",
        standing: pull.standing,
        work,
      },
      unnamedStandingReader,
      { ladder: input.ladder },
    );
    return [
      {
        pull,
        title: changeWorkTitle(pull),
        state: "merged" as const,
        holder: { kind: "nobody" } as const,
        who: input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate",
        numberLabel: `#${pull.number}`,
        status,
        button: undefined,
        tone: status.rung,
        ...(named === undefined ? {} : { rowState: named, view: rowStateView(named, undefined) }),
        ...(ask === undefined ? {} : { need: ask.kind }),
        release,
      },
    ];
  });
  const labels = boardNumberLabels([...drafts, ...open, ...merged]);
  return {
    inProgress: labels(drafts),
    inReview: labels(open),
    merged: labels(merged),
  };
}

/**
 * A change's number names it on one Board only while no other row there has it: two
 * repositories of an application number their changes apart, so where rows share a number each
 * says its repository before it ("app #5", "docs #5").
 */
function boardNumberLabels(rows: ReadonlyArray<BoardChangeRow>) {
  const repositories = new Map<number, Set<string>>();
  for (const { pull } of rows) {
    repositories.set(
      pull.number,
      (repositories.get(pull.number) ?? new Set()).add(pull.repository),
    );
  }
  return <Row extends BoardChangeRow>(lane: ReadonlyArray<Row>): Row[] =>
    lane.map((row) =>
      (repositories.get(row.pull.number)?.size ?? 0) > 1
        ? { ...row, numberLabel: `${row.pull.repository} #${row.pull.number}` }
        : row,
    );
}
