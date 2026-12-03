import { OperationStopped } from "@t3tools/client-runtime/data";
import { changeReviewActions, ZeropsApiError } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";
import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";

import { changeWorkKey } from "@t3tools/client-runtime/data";
import type { WorkGroup, WorkRow } from "./work.logic";
import type { ChangeWrite, WorkBarInput } from "./workBar.logic";

const batchWords = {
  accept: {
    minimum: 2,
    start: "Accept all",
    sentence: "Accepts the drafts that wait for you, one at a time.",
    running: "Accepting",
    done: "accepted",
    refused: "Could not accept",
  },
  merge: {
    minimum: 2,
    start: "Merge all",
    sentence: "Merges the checked work that waits for you, one at a time.",
    running: "Merging",
    done: "merged",
    refused: "Could not merge",
  },
} as const;

export type WorkBatchAction = keyof typeof batchWords;
export type WorkBatchControl = "start" | "stop";
type WorkBatchWrite = Extract<
  ChangeWrite["write"],
  { readonly kind: "accept-revision" | "merge-reviewed-change" }
>;

/** Queue the reader's offered presses, using the Draft pin for Accept and the version pin for Merge. */
export function workBatchQueue(
  action: WorkBatchAction,
  rows: ReadonlyArray<WorkRow>,
  changes: ReadonlyArray<HqChange> | undefined,
) {
  const reads = new Map(changes?.map((change) => [keyOf(change), change]));
  const entries = rows.flatMap((row) => {
    if (row.change === null || !row.waits) return [];
    const change = reads.get(row.key);
    if (change === undefined) return [];
    const look = changeReviewLook(
      change,
      action === "merge" ? change.acceptedVersion?.number : undefined,
    );
    if (action === "accept" && !look.draft) return [];
    const write = changeReviewActions(change, look)
      .map((offer) => ("write" in offer ? offer.write : undefined))
      .find((write): write is WorkBatchWrite =>
        action === "merge"
          ? write?.kind === "merge-reviewed-change"
          : write?.kind === "accept-revision" && write.wish === "change",
      );
    if (write === undefined) return [];
    const target = {
      kind: "change" as const,
      groupId: change.appId,
      repository: change.repo,
      number: change.number,
      write,
    };
    return [{ target, baseNumber: change.base?.number }];
  });
  return reviewQueueOrder(entries).map(({ write }) => write);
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

/** A Work tab owns its queue. Closing it abandons the remaining presses. */
export function workBatchSequence(
  action: WorkBatchAction,
  publish: (state: WorkBatchState) => void,
) {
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
      if (read().kind !== "idle" || queue.length < batchWords[action].minimum) return;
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

export function workBatchBar(
  action: WorkBatchAction,
  state: WorkBatchState,
  count: number,
): WorkBarInput<WorkBatchControl> | null {
  const copy = batchWords[action];
  switch (state.kind) {
    case "idle":
      return count < copy.minimum
        ? null
        : {
            state: "",
            tone: "quiet",
            presses: [
              {
                id: "start",
                action: "start",
                label: `${copy.start} (${count})`,
                sentence: copy.sentence,
              },
            ],
          };
    case "running":
    case "stopping":
      return {
        state: `${copy.running} ${state.position} of ${state.total}`,
        tone: "busy",
        blocked: state.kind === "stopping",
        presses: [{ id: "stop", action: "stop", label: "Stop" }],
      };
    case "done": {
      const succeeded = state.results.filter(({ outcome }) => outcome.kind === "succeeded").length;
      const conflicts = state.results.filter(({ outcome }) => outcome.kind === "conflict");
      const refused = state.results.filter(({ outcome }) => outcome.kind === "refused");
      const last = state.results.at(-1);
      const words = [`${succeeded} ${copy.done}`];
      const [conflict] = conflicts;
      if (conflict !== undefined)
        words.push(
          conflicts.length === 1
            ? `#${conflict.link.number} conflicts with main`
            : `${conflicts.length} conflict with main`,
        );
      const [refusal] = refused;
      if (refusal !== undefined)
        words.push(
          refused.length === 1 ? `#${refusal.link.number} refused` : `${refused.length} refused`,
        );
      if (last?.outcome.kind === "unsent") words.push(`#${last.link.number} was not sent`);
      if (last?.outcome.kind === "unconfirmed")
        words.push(`#${last.link.number} has no confirmed result`);
      return { state: words.join(" · "), tone: words.length > 1 ? "failed" : "quiet", presses: [] };
    }
  }
}

function keyOf({ repo, number }: Pick<WorkBatchWrite["link"], "repo" | "number">) {
  return changeWorkKey(repo, number);
}

export type WorkBatchRowNote =
  | { readonly kind: "running"; readonly words: string }
  | { readonly kind: "failed"; readonly words: string };

export function workBatchList(
  action: WorkBatchAction,
  state: WorkBatchState,
  rows: ReadonlyArray<WorkRow>,
): {
  readonly rows: ReadonlyArray<WorkRow>;
  readonly notes?: ReadonlyMap<string, WorkBatchRowNote>;
  readonly leading?: WorkGroup;
} {
  if (state.kind === "idle") return { rows };
  const copy = batchWords[action];
  const notes = new Map<string, WorkBatchRowNote>();
  const first = new Set<string>();
  if (state.kind !== "done") {
    const key = keyOf(state.current);
    first.add(key);
    notes.set(key, { kind: "running", words: copy.running.toLowerCase() });
  }
  for (const { link, outcome } of state.results) {
    const key = keyOf(link);
    if (outcome.kind === "succeeded") continue;
    notes.set(key, { kind: "failed", words: outcome.reason });
    const lead = outcome.kind === "conflict" || (action === "accept" && outcome.kind === "refused");
    if (state.kind === "done" && lead) first.add(key);
  }
  const leads = (row: WorkRow) => row.change !== null && first.has(row.key);
  const leading = rows.filter(leads);
  if (leading.length === 0) return { rows, notes };
  const remaining = rows.filter((row) => !leads(row));
  if ((action === "accept" || state.kind === "done") && leading.every((row) => row.waits))
    return { rows: [...leading, ...remaining], notes };
  return {
    rows: remaining,
    notes,
    leading: {
      key: "leading",
      label: state.kind === "done" ? copy.refused : copy.running,
      rows: leading,
    },
  };
}
