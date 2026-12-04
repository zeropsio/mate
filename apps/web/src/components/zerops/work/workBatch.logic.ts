import { changeWorkKey, OperationStopped } from "@t3tools/client-runtime/data";
import { WORK_BATCH_WORDS, WORK_PRESS_WORDS, ZeropsApiError } from "@t3tools/client-runtime/zerops";

import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";
import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";

import type { WorkRow } from "./work.logic";
import type { ChangeWrite } from "./workBar.logic";

const minimum = 2;

export type WorkBatchAction = keyof typeof WORK_BATCH_WORDS;
type WorkBatchWrite = Extract<
  ChangeWrite["write"],
  { readonly kind: "accept-revision" | "merge-reviewed-change" }
>;

export interface WorkBatchItem {
  readonly key: string;
  readonly title: string;
  readonly write: WorkBatchWrite;
  readonly work: WorkRow;
}

export interface WorkBatchOffer {
  readonly action: WorkBatchAction;
  readonly label: string;
  readonly items: ReadonlyArray<WorkBatchItem>;
}

/** Queue the reader's offered presses, using the Draft pin for Accept and the version pin for Merge. */
export function workBatchOffer(
  action: WorkBatchAction,
  rows: ReadonlyArray<WorkRow>,
): WorkBatchOffer | undefined {
  const entries = rows.flatMap((work) => {
    const { batch, title } = work;
    if (batch === undefined) return [];
    if ((action === "accept") !== (batch.write.kind === "accept-revision")) return [];
    const { write, baseNumber } = batch;
    const { appId: groupId, repo: repository, number } = write.link;
    return [
      {
        target: {
          kind: "change" as const,
          groupId,
          repository,
          number,
          key: changeWorkKey(repository, number),
          title,
          write,
          work,
        },
        baseNumber,
      },
    ];
  });
  if (entries.length < minimum) return undefined;
  const items = reviewQueueOrder(entries);
  return { action, items, label: `${WORK_BATCH_WORDS[action].press} ${items.length}…` };
}

type BatchOutcome =
  | { readonly kind: "succeeded" }
  | { readonly kind: "conflict" | "refused" | "unsent" | "unconfirmed"; readonly reason: string };

function batchFailure(cause: unknown): BatchOutcome {
  if (cause instanceof OperationStopped) {
    if (cause.writeNotSent) return { kind: "unsent", reason: cause.message };
    return { kind: cause.code === "conflict" ? "conflict" : "refused", reason: cause.message };
  }
  return {
    kind: "unconfirmed",
    reason:
      cause instanceof ZeropsApiError && cause.kind === "uncertain" ? cause.message : HQ_UNFOLLOWED,
  };
}

interface BatchResult {
  readonly link: WorkBatchWrite["link"];
  readonly outcome: BatchOutcome;
}

export type WorkBatchState =
  | { readonly kind: "idle" }
  | {
      readonly kind: "running" | "stopping";
      readonly current: WorkBatchWrite["link"];
      readonly position: number;
      readonly total: number;
      readonly results: ReadonlyArray<BatchResult>;
    }
  | { readonly kind: "done"; readonly results: ReadonlyArray<BatchResult> };

export const WORK_BATCH_IDLE: WorkBatchState = { kind: "idle" };

/** The open batch step owns its queue. Closing it abandons the remaining presses. */
export function workBatchSequence(publish: (state: WorkBatchState) => void) {
  type State = WorkBatchState | { readonly kind: "closed" };
  let state: State = WORK_BATCH_IDLE;
  const read = (): State => state;
  function show(next: WorkBatchState) {
    state = next;
    publish(next);
  }
  return {
    async start(
      queue: ReadonlyArray<WorkBatchWrite>,
      run: (write: WorkBatchWrite) => Promise<void>,
    ) {
      if (read().kind !== "idle" || queue.length < minimum) return;
      const results: BatchResult[] = [];
      for (const [index, write] of queue.entries()) {
        show({
          kind: "running",
          current: write.link,
          position: index + 1,
          total: queue.length,
          results: results.slice(),
        });
        const outcome: BatchOutcome = await run(write).then(
          () => ({ kind: "succeeded" }),
          batchFailure,
        );
        const current = read();
        if (current.kind === "closed") return;
        results.push({ link: write.link, outcome });
        const interrupted = outcome.kind === "unsent" || outcome.kind === "unconfirmed";
        if (current.kind === "stopping" || interrupted) break;
      }
      show({ kind: "done", results });
    },
    stop() {
      if (state.kind === "running") show({ ...state, kind: "stopping" });
    },
    close() {
      state = { kind: "closed" };
    },
  };
}

export function workBatchBar(action: WorkBatchAction, state: WorkBatchState, count: number) {
  const copy = WORK_BATCH_WORDS[action];
  const accept = action === "accept";
  const verb = accept ? "Accept" : "Merge";
  switch (state.kind) {
    case "idle":
      return {
        title: `${verb} ${count}`,
        line: accept
          ? "Accept checks each work with its own clean build. Try each work first, then merge it when the check passes."
          : "Merges them one at a time in the order they build on each other. If one clashes with main, the rest still go ahead.",
        press: { action: "start" as const, label: `${verb} ${count}`, enabled: count >= minimum },
      };
    case "running":
    case "stopping":
      return {
        title: `${accept ? "Accepting" : "Merging"} ${state.position} of ${state.total}`,
        line:
          state.kind === "stopping"
            ? "Waiting for the current press to finish."
            : accept
              ? "Keep this open until all presses are sent. Closing it stops the rest, and the checks already sent run by themselves."
              : "Keep this open until all presses are sent. Closing this stops the remaining presses.",
        press: {
          action: "stop" as const,
          label: WORK_PRESS_WORDS.stop,
          enabled: state.kind === "running",
        },
      };
    case "done": {
      const succeeded = state.results.filter(({ outcome }) => outcome.kind === "succeeded").length;
      return {
        title: `${succeeded} ${copy.completed}`,
        line: accept && succeeded > 0 ? "Their checks run now." : undefined,
        press: { action: "done" as const, label: "Done", enabled: true },
      };
    }
  }
}

/** Match receipts to the pinned works, bringing anything that needs attention to the top. */
export function workBatchRows(items: ReadonlyArray<WorkBatchItem>, state: WorkBatchState) {
  const results = new Map(
    (state.kind === "idle" ? [] : state.results).map(({ link, outcome }) => [
      changeWorkKey(link.repo, link.number),
      outcome,
    ]),
  );
  const current =
    state.kind === "running" || state.kind === "stopping"
      ? changeWorkKey(state.current.repo, state.current.number)
      : undefined;
  const rows = items.map((item) => ({
    item,
    outcome: results.get(item.key),
    current: item.key === current,
  }));
  if (state.kind !== "done") return rows;
  const failed = ({ outcome }: (typeof rows)[number]) =>
    outcome !== undefined && outcome.kind !== "succeeded";
  return [...rows.filter(failed), ...rows.filter((row) => !failed(row))];
}
