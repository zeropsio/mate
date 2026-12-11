/**
 * A Board take's lifecycle as data: each thing that befalls a task a person took into a
 * conversation, and the state it moves the take to from each state it may be in. `evolve` moves
 * a take only through these functions, so no rule moves a take where the table does not say.
 * `none` is a task never taken into the conversation: only its brief takes it in, and nothing else
 * befalls it there.
 *
 * - taken: its brief is in the conversation; its turns do not stand in its chapter now.
 * - chapter: a run of its task reached the agent last; each turn tells the agent its id.
 * - released: HQ stopped it or put it back; no turn names it until its brief comes again.
 *
 * @module engine/domain/takeTable
 */

export type TakeState = "taken" | "chapter" | "released";

/**
 * - briefed: its brief arrives in the conversation (a Take).
 * - sent: a run of its task (its brief, or a continuation of its run) reaches the agent.
 * - overtaken: a run of another taken task reaches the agent.
 * - released: HQ stops the task or puts it back.
 */
export type TakeEvent = "briefed" | "sent" | "overtaken" | "released";

export const TAKE_MOVES = {
  briefed: { none: "taken", taken: "taken", chapter: "chapter", released: "taken" },
  // A continuation of a released task's run carries on its work but names it no more.
  sent: { taken: "chapter", chapter: "chapter", released: "released" },
  overtaken: { taken: "taken", chapter: "taken", released: "released" },
  released: { taken: "released", chapter: "released", released: "released" },
} as const satisfies { readonly briefed: Record<TakeState | "none", TakeState> } & Record<
  Exclude<TakeEvent, "briefed">,
  Record<TakeState, TakeState>
>;

/** A Board task a person took into the conversation, keyed by HQ's task id. */
export interface Take {
  readonly taskId: string;
  readonly state: TakeState;
  /** Its title as the brief that last reached the agent says; null: none said one. */
  readonly title: string | null;
}

/** The take whose chapter the conversation stands in: at most one, since `sent` steps back every other. */
export const chapterOf = (takes: ReadonlyArray<Take>): Take | undefined =>
  takes.find((take) => take.state === "chapter");

/** Its brief arrived: the take comes last of the takes, in the order of their latest Take. */
export const takeBriefed = (takes: ReadonlyArray<Take>, taskId: string): ReadonlyArray<Take> => {
  const take = takes.find((each) => each.taskId === taskId);
  return [
    ...takes.filter((each) => each.taskId !== taskId),
    { taskId, state: TAKE_MOVES.briefed[take?.state ?? "none"], title: take?.title ?? null },
  ];
};

/**
 * A run of `taskId` reached the agent: its take enters its chapter, with `title` where the run's
 * brief says one, and the take that stood in it steps back. A take that enters no chapter (a
 * released one), or a task never taken in, moves nothing.
 */
export const takeSent = (
  takes: ReadonlyArray<Take>,
  taskId: string,
  title: string | null | undefined,
): ReadonlyArray<Take> => {
  const take = takes.find((each) => each.taskId === taskId);
  if (take === undefined || TAKE_MOVES.sent[take.state] !== "chapter") return takes;
  return takes.map((each) =>
    each.taskId === taskId
      ? { ...each, state: "chapter", title: title ?? each.title }
      : { ...each, state: TAKE_MOVES.overtaken[each.state] },
  );
};

/** HQ stopped the task or put it back. */
export const takeReleased = (takes: ReadonlyArray<Take>, taskId: string): ReadonlyArray<Take> =>
  takes.map((take) =>
    take.taskId === taskId ? { ...take, state: TAKE_MOVES.released[take.state] } : take,
  );
