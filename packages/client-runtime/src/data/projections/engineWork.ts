/**
 * The work of one conversation as it stands now: the runs that were its work, whether the last of
 * them goes on, what it is doing this moment and what holds it. One picture, replaced as a whole,
 * for a reader that tells the work in words instead of drawing its cards.
 *
 * What it does is only the kind of its step: never a title, an argument, a file's name or an
 * output, so a reader may pass it on.
 */
import type { RunEnd } from "@t3tools/contracts";

import { engineConversationId, type EngineConversationKey } from "../families/mateEngine.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { engineRunCards, type EngineLiveCall, type EngineRunCard } from "./mateEngine.ts";

export interface EngineWorkRun {
  readonly id: string;
  readonly card: string;
  /** Its place among the conversation's runs. */
  readonly ordinal: number;
  /** The work goes on: the run, its helpers, or the run a restart hands it to. */
  readonly on: boolean;
  readonly since: number | null;
  readonly end: RunEnd | null;
  /** The message its result stands in, once it was done: what a work cut short said last is none. */
  readonly answerId: string | null;
}

/** The kinds of step told apart; `thinks`: no call is open, it thinks or writes. */
export type EngineWorkStepKind =
  | "command"
  | "edit"
  | "read"
  | "search"
  | "web"
  | "look"
  | "helper"
  | "deploy"
  | "tool"
  | "thinks";

export interface EngineWorkStep {
  readonly kind: EngineWorkStepKind;
  /** When its call began; `null`: not known. */
  readonly since: number | null;
}

export interface EngineWork {
  /** Oldest first; a message that waits for its turn is none yet, one taken back never was. */
  readonly runs: ReadonlyArray<EngineWorkRun>;
  /** What the work does now; `null`: none runs, or it waits on a person. */
  readonly step: EngineWorkStep | null;
  /** A usage limit holds the work; until when, where it is known. */
  readonly paused: { readonly until: number | null } | null;
  /** What it waits on that no request of its own stands for. */
  readonly holds: { readonly on: string; readonly words: string } | null;
}

export const NO_ENGINE_WORK: EngineWork = Object.freeze({
  runs: [],
  step: null,
  paused: null,
  holds: null,
});

const TOLD_STEPS: ReadonlySet<string> = new Set<EngineWorkStepKind>([
  "command",
  "edit",
  "read",
  "search",
  "web",
  "look",
  "helper",
]);

const stepOf = (call: EngineLiveCall | undefined): EngineWorkStep => {
  if (call === undefined) return { kind: "thinks", since: null };
  const kind = call.toolName.endsWith("zerops_deploy")
    ? "deploy"
    : TOLD_STEPS.has(call.step)
      ? (call.step as EngineWorkStepKind)
      : "tool";
  return { kind, since: Date.parse(call.startedAt) };
};

export function engineWorkOf(cards: Readonly<Record<string, EngineRunCard>>): EngineWork {
  const held = Object.entries(cards);
  // The row's word on the conversation stands at one card alone.
  const state = held.find(([, card]) => card.state !== undefined)?.[1].state;
  const running = held.flatMap(([, card]) =>
    card.runs.filter((run) => run.state !== "queued" && run.state !== "ended"),
  );
  const helped = held.some(([, card]) => card.waitsOn !== undefined);
  const busy = running.length > 0 || helped || state?.kind === "paused";
  const began = (run: EngineRunCard["runs"][number]) =>
    run.state === "queued" ? !busy : run.startedAt !== null || run.end?.kind !== "stopped";

  const runs = held
    .flatMap(([card, { runs: its, atWork, waitsOn, state: row }]) =>
      its.filter(began).map((run, index, told): EngineWorkRun => {
        const { end } = run;
        const goesOn = index === told.length - 1 && (atWork === true || waitsOn !== undefined);
        const on =
          run.state !== "ended" ||
          goesOn ||
          end?.kind === "folded" ||
          (end?.kind === "cut-by-restart" && end.continuedBy !== null);
        return {
          id: run.id,
          card,
          ordinal: run.ordinal,
          on,
          since: goesOn && row?.kind === "working" ? row.since : null,
          end: on ? null : (end ?? null),
          // While it runs, or where it was cut short, this names its newest remark, not its result.
          answerId: !on && end?.kind === "completed" ? run.summary.answerItemId : null,
        };
      }),
    )
    .toSorted((a, b) => a.ordinal - b.ordinal);

  const last = runs.at(-1);
  const calls = held.flatMap(([, card]) => card.liveCalls);
  const step =
    last?.on !== true ||
    (running.length === 0 && !helped) ||
    state?.kind === "waiting" ||
    state?.kind === "paused"
      ? null
      : running.length === 0 && helped
        ? ({ kind: "helper", since: null } as const)
        : stepOf(calls.at(-1));
  return {
    runs,
    step,
    paused:
      state?.kind === "paused"
        ? { until: last?.end?.kind === "usage-limit" ? last.end.resetsAt : null }
        : null,
    holds:
      state?.kind === "waiting" && state.on !== "question" && state.on !== "approval"
        ? { on: state.on, words: state.words ?? "" }
        : null,
  };
}

export const engineWork: Projection<EngineConversationKey, EngineWork> = {
  name: "engineWork",
  keyOf: engineConversationId,
  equals: sameValue,
  derive: (read, key) => engineWorkOf(engineRunCards.derive(read, key)),
};
