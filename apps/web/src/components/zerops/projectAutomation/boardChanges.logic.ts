import type {
  ChangePlacement,
  FlowPullRequest,
  StandingReader,
  WorkState,
} from "@t3tools/client-runtime/zerops";
import { changeWorkKey, type AppWorkRow } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";
import { taskDeliveryStatus } from "~/zerops/taskStatus";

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
  readonly work: HqWorkVerdict;
  readonly appWork?: AppWorkRow | undefined;
  readonly holder: ChangeHolder;
  readonly mateIsMine?: boolean | undefined;
  readonly endsMerged: boolean;
  readonly failure?: string | undefined;
  readonly lane: WorkState;
  readonly taskId: string | null;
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
  const rows: BoardChangeRow[] = [];
  for (const pull of input.changes ?? []) {
    const work = input.workRows?.get(changeWorkKey(pull.repository, pull.number));
    const verdict = work ?? pull.work;
    if (verdict === undefined || verdict.state === "unknown") continue;
    const { state } = verdict;
    const mate = input.mateOf?.(pull.mateProjectId);
    const terminal = state === "merged" || state === "live" || state === "ended";
    rows.push({
      pull,
      work: verdict,
      appWork: work,
      lane: state,
      taskId: work?.task ?? pull.task?.id ?? null,
      holder: terminal ? { kind: "nobody" } : changeHolder(pull, input.reader, pull.asks === true),
      mateIsMine: mate?.mine,
      endsMerged: state === "merged" && taskDeliveryStatus("merged", verdict) !== "unreleased",
      failure: work?.failed[0],
    });
  }
  rows.sort(
    ({ pull: left }, { pull: right }) =>
      (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
  );
  return { rows };
}

export type BoardChangeOverview = ReturnType<typeof boardChangeRows>;
