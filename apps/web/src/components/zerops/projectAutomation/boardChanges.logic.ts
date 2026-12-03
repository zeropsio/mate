import {
  changeLineTone,
  changeNextWords,
  changePressWords,
  changeStatus,
  flowStandingLine,
  readerMoveWords,
  workState,
  type ChangePlacement,
  type ChangeStandingLine,
  type ChangeStatus,
  type FlowPullRequest,
  type ReleaseStanding,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { readerMove, standingRow } from "@t3tools/client-runtime/zerops/standingTable";

import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { askAct, type AskAction } from "~/zerops/waiting.logic";

/**
 * Who holds a change now, as its row's lead draws them: the Mate whose Draft it is, the person
 * whose move it is (the reader where it asks them, else the people HQ names next), or nobody — a
 * change that merged or ended, or one that waits for whichever merger takes it (`words`).
 */
export type ChangeHolder =
  | { readonly kind: "mate" }
  | { readonly kind: "person"; readonly userId: string; readonly name: string }
  | { readonly kind: "nobody"; readonly words?: string };

export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  /** Who holds it now (`changeHolder`). */
  readonly holder: ChangeHolder;
  /** Merged, and nothing says it goes live: its line ends at Merged (`workLine`). */
  readonly endsMerged: boolean;
  readonly who: string;
  /** Its number as every lane says it: "#8". */
  readonly numberLabel: string;
  readonly status: ChangeStatus;
  /** The next move HQ names, where the status has not already said it. */
  readonly next: string | undefined;
  /** What the reader does next on it (`readerMove`), after where it stands: "Merge it". */
  readonly move?: string;
  readonly asks: boolean;
  /** The reader's one press, in the box only: outside it the move is someone else's. */
  readonly button: ChangeStandingLine["button"];
  readonly act?: AskAction;
  /**
   * Where it stands needs attention, as the words it says do (`changeLineTone`): a conflict, a
   * failed build or checks, a dropped base; never a quiet state the reader is asked about.
   */
  readonly stuck: boolean;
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
 * Who holds an open change now: the reader where it asks them; else the first person HQ names
 * next — the reader where it names them among others; nobody where it waits for any merger; and
 * its Mate otherwise, the Draft being its own.
 */
export function changeHolder(
  pull: Pick<FlowPullRequest, "next">,
  reader: Pick<StandingReader, "userId" | "person">,
  asks: boolean,
): ChangeHolder {
  const { userId } = reader;
  if (asks && userId !== undefined) return { kind: "person", userId, name: "you" };
  const who = pull.next?.who;
  if (Array.isArray(who)) {
    const id = userId !== undefined && who.includes(userId) ? userId : who[0];
    if (id !== undefined)
      return {
        kind: "person",
        userId: id,
        name: id === userId ? "you" : (reader.person(id) ?? "someone"),
      };
  }
  if (who === "mergers") return { kind: "nobody", words: "Waits for a merger" };
  return { kind: "mate" };
}

/**
 * The application's change rows, newest first. Their phase comes from the same HQ facts as
 * their status line. The Board's box reads their asks separately, once every open row is read.
 */
export function overviewSections(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateOf?: BoardChangeMateOf;
  readonly reader: Omit<StandingReader, "mateName">;
  readonly releaseOf?: (pull: FlowPullRequest) => ReleaseStanding | undefined;
  readonly ladder?: ChangePlacement["ladder"];
}) {
  const active: FlowPullRequest[] = [];
  const terminal: BoardChangeRow[] = [];
  for (const pull of input.changes ?? []) {
    const phase = workState({ kind: "change", change: pull, task: null });
    if (phase === "merged" || phase === "ended") {
      const release = phase === "merged" ? input.releaseOf?.(pull) : undefined;
      // Closed work carried by another merge has no separate release position to wait for.
      if (pull.merged && release === undefined) continue;
      terminal.push({
        pull,
        holder: { kind: "nobody" },
        endsMerged: phase === "merged" && release !== "waiting",
        who: input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate",
        numberLabel: `#${pull.number}`,
        status: changeStatus({ ...pull, repo: pull.repository, release }, undefined, {
          ladder: input.ladder,
        }),
        asks: false,
        next: undefined,
        button: undefined,
        stuck: false,
      });
    } else if (pull.heldBy === undefined || pull.acceptedVersion !== undefined) {
      active.push(pull);
    }
  }
  const read = active.flatMap((pull) => {
    const mate = input.mateOf?.(pull.mateProjectId);
    const reader = {
      ...input.reader,
      mateName: mate?.name ?? "Its Mate",
    };
    const line = flowStandingLine(pull, reader, { previews: mate?.previews });
    return line === undefined ? [] : [{ pull, line, mate, reader }];
  });
  const rows: BoardChangeRow[] = [];
  if (read.length === active.length) {
    read.sort(
      ({ pull: left }, { pull: right }) =>
        (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
    );
    for (const { pull, line, mate, reader } of read) {
      const asks = line.tone === "asks";
      const author = pull.authorUserId ?? undefined;
      const who =
        mate?.automated === true
          ? mate.name
          : mate?.mine === true || (author !== undefined && author === reader.userId)
            ? "You"
            : ((author === undefined ? undefined : reader.person(author)) ?? reader.mateName);
      const move = readerMove(pull, reader.userId);
      const press = asks ? standingRow(pull)?.presses[0] : undefined;
      rows.push({
        pull,
        holder: changeHolder(pull, reader, asks),
        endsMerged: false,
        who,
        numberLabel: `#${pull.number}`,
        status: line.status,
        asks,
        next:
          asks ||
          (line.phraseKey === "mergeable" &&
            (line.status.place === "preview" || line.status.previewNote === undefined) &&
            pull.next?.move === "merge")
            ? undefined
            : changeNextWords({ repo: pull.repository, next: pull.next }, reader, who),
        button: asks ? line.button : undefined,
        ...(asks
          ? {
              act: askAct({
                kind: "change",
                change: {
                  press: press === undefined ? line.button : changePressWords(press).label,
                },
              }),
            }
          : {}),
        stuck: changeLineTone(line) === "attention",
        // Mid-sentence, a Mate not read yet is "its Mate": "Ask its Mate to merge main into it".
        ...(move === undefined ? {} : { move: readerMoveWords(move, mate?.name ?? "its Mate") }),
      });
    }
  }
  return { rows: [...rows, ...terminal] };
}

export type BoardChangeOverview = ReturnType<typeof overviewSections>;
