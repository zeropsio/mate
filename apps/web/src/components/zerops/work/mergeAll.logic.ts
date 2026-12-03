import { OperationStopped } from "@t3tools/client-runtime/data";
import {
  changeReviewActions,
  ZeropsApiError,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";
import { queuedKey, reviewQueueOrder } from "~/zerops/reviewQueue.logic";

import type { WorkRow } from "./work.logic";
import type { WorkBarInput } from "./workBar.logic";

type MergeWrite = Extract<
  Extract<ReviewAction, { readonly write: unknown }>["write"],
  {
    readonly kind: "merge-reviewed-change";
  }
>;

export function mergeAllQueue(
  rows: ReadonlyArray<WorkRow>,
  changes: ReadonlyArray<HqChange> | undefined,
) {
  const reads = new Map(changes?.map((change) => [keyOf(change), change]));
  const entries = rows.flatMap((row) => {
    if (row.kind !== "change" || !row.waits) return [];
    const change = reads.get(row.key);
    if (change === undefined) return [];
    const look = changeReviewLook(change, change.acceptedVersion?.number);
    const write = changeReviewActions(change, look)
      .map((action) => ("write" in action ? action.write : undefined))
      .find((write) => write?.kind === "merge-reviewed-change");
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

type MergeOutcome =
  | { readonly kind: "merged" }
  | { readonly kind: "conflict" | "refused" | "unsent" | "unconfirmed"; readonly reason: string };

function mergeAllFailure(cause: unknown): MergeOutcome {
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

interface MergeResult {
  readonly link: MergeWrite["link"];
  readonly outcome: MergeOutcome;
}

export type MergeAllState =
  | { readonly kind: "idle" }
  | {
      readonly kind: "running" | "stopping";
      readonly current: MergeWrite["link"];
      readonly position: number;
      readonly total: number;
      readonly results: ReadonlyArray<MergeResult>;
    }
  | { readonly kind: "done"; readonly results: ReadonlyArray<MergeResult> };

export const MERGE_ALL_IDLE: MergeAllState = { kind: "idle" };

/** A Checked tab owns its queue. Closing it abandons the remaining presses. */
export function mergeAllSequence(publish: (state: MergeAllState) => void) {
  type State = MergeAllState | { readonly kind: "closed" };
  let state: State = MERGE_ALL_IDLE;
  const read = (): State => state;
  function show(next: MergeAllState) {
    state = next;
    publish(next);
  }
  return {
    async start(queue: ReadonlyArray<MergeWrite>, merge: (write: MergeWrite) => Promise<void>) {
      if (read().kind !== "idle" || queue.length < 2) return;
      const results: MergeResult[] = [];
      for (const [index, write] of queue.entries()) {
        show({
          kind: "running",
          current: write.link,
          position: index + 1,
          total: queue.length,
          results: results.slice(),
        });
        const outcome: MergeOutcome = await merge(write).then(
          () => ({ kind: "merged" }),
          mergeAllFailure,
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

type MergeAllPress = "start" | "stop";

export function mergeAllBar(
  state: MergeAllState,
  count: number,
): WorkBarInput<MergeAllPress> | null {
  switch (state.kind) {
    case "idle":
      return count < 2
        ? null
        : {
            state: "",
            tone: "quiet",
            presses: [
              {
                id: "start",
                action: "start",
                label: `Merge all (${count})`,
                sentence: "Merges the checked work that waits for you, one at a time.",
              },
            ],
          };
    case "running":
    case "stopping":
      return {
        state: `Merging ${state.position} of ${state.total}`,
        tone: "busy",
        blocked: state.kind === "stopping",
        presses: [{ id: "stop", action: "stop", label: "Stop" }],
      };
    case "done": {
      const merged = state.results.filter(({ outcome }) => outcome.kind === "merged").length;
      const conflicts = state.results.filter(({ outcome }) => outcome.kind === "conflict");
      const refused = state.results.filter(({ outcome }) => outcome.kind === "refused");
      const last = state.results.at(-1);
      const words = [`${merged} merged`];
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

function keyOf({ repo, number }: Pick<MergeWrite["link"], "repo" | "number">) {
  return queuedKey({ repository: repo, number });
}

export type MergeAllRowNote =
  | { readonly kind: "merging"; readonly words: string }
  | { readonly kind: "failed"; readonly words: string };

export function mergeAllList(
  state: MergeAllState,
  rows: ReadonlyArray<WorkRow>,
): {
  readonly rows: ReadonlyArray<WorkRow>;
  readonly notes?: ReadonlyMap<string, MergeAllRowNote>;
  readonly leading?: ReadonlyArray<WorkRow>;
} {
  if (state.kind === "idle") return { rows };
  const notes = new Map<string, MergeAllRowNote>();
  const first = new Set<string>();
  if (state.kind !== "done") {
    const key = keyOf(state.current);
    first.add(key);
    notes.set(key, { kind: "merging", words: "merging" });
  }
  for (const { link, outcome } of state.results) {
    const key = keyOf(link);
    if (outcome.kind === "merged") continue;
    notes.set(key, { kind: "failed", words: outcome.reason });
    if (state.kind === "done" && outcome.kind === "conflict") first.add(key);
  }
  const leads = (row: WorkRow) => row.kind === "change" && first.has(row.key);
  const leading = rows.filter(leads);
  const remaining = rows.filter((row) => !leads(row));
  if (state.kind === "done" && leading.every((row) => row.waits))
    return { rows: [...leading, ...remaining], notes };
  return { leading, notes, rows: remaining };
}
