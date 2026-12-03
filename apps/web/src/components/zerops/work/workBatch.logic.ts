import { OperationStopped } from "@t3tools/client-runtime/data";
import { WORK_BATCH_WORDS, WORK_PRESS_WORDS, ZeropsApiError } from "@t3tools/client-runtime/zerops";

import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";
import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";

import { workActivity } from "./ActivityLine";
import type { WorkRow } from "./work.logic";
import type { ChangeWrite, WorkBarInput } from "./workBar.logic";

const minimum = 2;

export type WorkBatchAction = keyof typeof WORK_BATCH_WORDS;
export type WorkBatchControl = "start" | "stop";
type WorkBatchWrite = Extract<
  ChangeWrite["write"],
  { readonly kind: "accept-revision" | "merge-reviewed-change" }
>;

/** Queue the reader's offered presses, using the Draft pin for Accept and the version pin for Merge. */
export function workBatchQueue(action: WorkBatchAction, rows: ReadonlyArray<WorkRow>) {
  const entries = rows.flatMap(({ batch, ask }) => {
    if (ask === null || batch === undefined) return [];
    if ((action === "accept") !== (batch.write.kind === "accept-revision")) return [];
    const { write, baseNumber } = batch;
    const { appId: groupId, repo: repository, number } = write.link;
    return [
      { target: { kind: "change" as const, groupId, repository, number, write }, baseNumber },
    ];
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

export function workBatchBar(
  action: WorkBatchAction,
  state: WorkBatchState,
  count: number,
): (WorkBarInput<WorkBatchControl> & { readonly reason?: string | undefined }) | null {
  const copy = WORK_BATCH_WORDS[action];
  switch (state.kind) {
    case "idle":
      return count < minimum
        ? null
        : {
            state: "",
            tone: "quiet",
            presses: [
              {
                id: "start",
                action: "start",
                label: `${copy.press} (${count})`,
              },
            ],
          };
    case "running":
    case "stopping": {
      const activity = workActivity({
        busy: [
          {
            kind: action === "accept" ? "preview" : "merging",
            step: state.position,
            of: state.total,
            batch: true,
          },
        ],
        failed: [],
      });
      return {
        state: activity?.words ?? "",
        tone: "busy",
        activity,
        blocked: state.kind === "stopping",
        presses: [{ id: "stop", action: "stop", label: WORK_PRESS_WORDS.stop }],
      };
    }
    case "done": {
      const succeeded = state.results.filter(({ outcome }) => outcome.kind === "succeeded").length;
      const conflicts = state.results.filter(({ outcome }) => outcome.kind === "conflict");
      const refused = state.results.filter(({ outcome }) => outcome.kind === "refused");
      const last = state.results.at(-1);
      const words = [`${succeeded} ${copy.completed}`];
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
      return {
        state: words.join(" · "),
        reason:
          state.results
            .flatMap(({ outcome }) => (outcome.kind === "succeeded" ? [] : [outcome.reason]))
            .join(" · ") || undefined,
        tone: words.length > 1 ? "failed" : "quiet",
        presses: [],
      };
    }
  }
}
