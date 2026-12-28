/** A Mate's stand-up: the first thing it does, once per project. Its states and its moves; it reads and writes nothing. */
import { IsoDateTime, ZeropsUserId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

/**
 * `server:claimed`: its send is on its way, resumed after a restart (its ids make it go out once). `server`: it went out.
 * `server:failed`: its send failed, until its asker tries again. `none` (nobody asked) and `skipped` (the conversation
 * was under way): settled without one. `browser`, `browser:claimed`: a browser sent it before the server did.
 */
export const StandUpState = Schema.Literals([
  "server:claimed",
  "server",
  "server:failed",
  "none",
  "skipped",
  "browser",
  "browser:claimed",
]);
export type StandUpState = typeof StandUpState.Type;

export const StandUp = Schema.Struct({
  projectId: Schema.String,
  threadId: Schema.String,
  commandId: Schema.String,
  startedAt: IsoDateTime,
  state: StandUpState,
  userId: ZeropsUserId,
});
export type StandUp = typeof StandUp.Type;

/** One as it is first recorded: on its way, or settled without one. A browser records none any more. */
export type NewStandUp = StandUp & { readonly state: "server:claimed" | "none" | "skipped" };

/** Where a stand-up may go from each state. */
const MOVES = {
  "server:claimed": ["server", "server:failed", "none"],
  server: ["server:claimed"], // the engine ended it before it reached the agent, and its asker tries again
  "server:failed": ["server:claimed"],
  none: [],
  skipped: [],
  browser: [],
  "browser:claimed": [],
} satisfies Record<StandUpState, ReadonlyArray<StandUpState>>;

/** One that ran, whatever came of it. */
export const ran = (it: StandUp) =>
  it.state === "server" ||
  it.state === "server:claimed" ||
  it.state === "browser" ||
  it.state === "browser:claimed";

/** Nothing is left to do. */
export const settled = (it: StandUp) => it.state !== "server:claimed";

declare const decided: unique symbol;

/** A decided move of one stand-up. Only this file makes one, so a store can write no other. */
export interface StandUpMove {
  readonly from: StandUp;
  readonly to: StandUp;
  readonly [decided]: true;
}

const move = (from: StandUp, to: Partial<StandUp> & Pick<StandUp, "state">) => {
  const allowed: ReadonlyArray<StandUpState> = MOVES[from.state];
  return allowed.includes(to.state) ? ({ from, to: { ...from, ...to } } as StandUpMove) : undefined;
};

export const wentOut = (it: StandUp) => move(it, { state: "server" });
export const didNotGoOut = (it: StandUp) => move(it, { state: "server:failed" });
export const nobodyToSendAs = (it: StandUp) => move(it, { state: "none" });
export const triedAgain = (it: StandUp, commandId: string, startedAt: string) =>
  move(it, { state: "server:claimed", commandId, startedAt });
