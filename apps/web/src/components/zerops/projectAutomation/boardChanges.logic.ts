import {
  changeLineTone,
  changeNextWords,
  changePressWords,
  changeStatus,
  flowStandingLine,
  READER_MOVE_WORD,
  knownWorkState,
  workStandingActivity,
  workStateWords,
  type WorkState,
  type ChangePlacement,
  type ChangeStandingLine,
  type ChangeStatus,
  type FlowPullRequest,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { readerMove, standingRow } from "@t3tools/client-runtime/zerops/standingTable";

import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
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
  /** Whether its Mate belongs to the reader, also named for a change from an older release. */
  readonly mateIsMine?: boolean | undefined;
  /** Merged with no further release pending. */
  readonly endsMerged: boolean;
  readonly who: string;
  /** Its number as every lane says it: "#8". */
  readonly numberLabel: string;
  readonly status: ChangeStatus;
  readonly failure?: string | undefined;
  readonly lane: WorkState;
  readonly taskId: string | null;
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

/** Render each admitted change with its projected or named Work verdict. */
export function boardChangeRows(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly workRows?: ReadonlyMap<string, AppWorkRow>;
  readonly mateOf?: BoardChangeMateOf;
  readonly reader: Omit<StandingReader, "mateName">;
}) {
  const rows = (input.changes ?? [])
    .filter(
      (pull) =>
        pull.heldBy === undefined ||
        input.workRows?.has(changeWorkKey(pull.repository, pull.number)) === true ||
        pull.work !== undefined,
    )
    .map((pull): BoardChangeRow => {
      const work = input.workRows?.get(changeWorkKey(pull.repository, pull.number));
      const verdict = work ?? pull.work;
      const failure = (work ?? workStandingActivity(pull.standing)).failed[0];
      const state = knownWorkState(verdict?.state);
      const mate = input.mateOf?.(pull.mateProjectId);
      const reader = { ...input.reader, mateName: mate?.name ?? "Its Mate" };
      const placement = { previews: mate?.previews };
      const terminal = state === "merged" || state === "live" || state === "ended";
      const line = terminal ? undefined : flowStandingLine(pull, reader, placement);
      const name = workStateWords(state, work?.busy);
      const status: ChangeStatus =
        state === "live" || state === "merged" || state === "unknown"
          ? {
              kind: state === "live" ? "live" : state === "merged" ? "arrived" : "open",
              short: name,
              sentence: `${pull.title} · ${name}`,
            }
          : (line?.status ?? changeStatus({ ...pull, repo: pull.repository }, reader, placement));
      const asks = work?.ask != null;
      const review = asks && failure === undefined;
      const author = pull.authorUserId ?? undefined;
      const who =
        mate?.automated === true
          ? mate.name
          : mate?.mine === true || (author !== undefined && author === reader.userId)
            ? "You"
            : ((author === undefined ? undefined : reader.person(author)) ?? reader.mateName);
      const move = terminal ? undefined : readerMove(pull, reader.userId);
      const press = review ? standingRow(pull)?.presses[0] : undefined;
      return {
        pull,
        lane: state,
        taskId: work?.task ?? pull.task?.id ?? null,
        holder: terminal ? { kind: "nobody" } : changeHolder(pull, reader, asks),
        mateIsMine: mate?.mine,
        endsMerged:
          state === "merged" &&
          verdict?.stands?.release !== "carried" &&
          verdict?.stands?.release !== "pending",
        who,
        numberLabel: `#${pull.number}`,
        status,
        failure,
        asks,
        next:
          terminal || asks || line?.phraseKey === "mergeable"
            ? undefined
            : changeNextWords({ repo: pull.repository, next: pull.next }, reader, who),
        button: review ? line?.button : undefined,
        ...(review
          ? {
              act: askAct({
                kind: "change",
                change: {
                  press: press === undefined ? line?.button : changePressWords(press).label,
                },
              }),
            }
          : {}),
        stuck: line !== undefined && changeLineTone(line) === "attention",
        ...(move === undefined ? {} : { move: READER_MOVE_WORD[move] }),
      };
    });
  rows.sort(
    ({ pull: left }, { pull: right }) =>
      (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
  );
  return { rows };
}

export type BoardChangeOverview = ReturnType<typeof boardChangeRows>;
