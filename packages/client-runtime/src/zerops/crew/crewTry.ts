/**
 * *Try its work* — a crewmate's menu on the conversation's line, and *Try it*
 * on a finished crew task's result row: the writer's work tried before any of
 * it is in the Mate's code. A writer whose app runs on its own crew port
 * opens that app, run first while it is stopped; one whose app cannot run on
 * its own — no crew port, or no run command — has its copy shown on the
 * Mate's dev service (*Show on dev*, the request and the grant at once) and
 * opens the dev address once dev serves it. A reader and the lead have no
 * copy, and nothing to try.
 *
 * The crew snapshot owns the run and Show-on-dev state. The address rule owns
 * where that work answers.
 *
 * Pure: no clock, no I/O.
 */
import type { CrewAttention, CrewHost, Crewmate } from "@t3tools/contracts";
import type { AppAddress } from "../placeAddresses.ts";
import { crewAppFailedWords, crewShowFailedWords, crewTryEndedWords } from "./phrases.ts";

/** Where a crewmate's work stands for trying. */
export type CrewTryState =
  /** Its own app runs. */
  | { readonly kind: "running" }
  /** Its own app is stopped: a press runs it, then opens it. */
  | { readonly kind: "stopped" }
  /** The crewmate holds the dev service for its copy. */
  | { readonly kind: "shown" }
  /** Its copy is on its way to dev: a press waits for it. */
  | { readonly kind: "showing" }
  /** Dev serves the Mate's tree: a press shows its copy there, then opens it. */
  | { readonly kind: "show" }
  /** Dev shows another crewmate's work, or is going back to the tree. */
  | { readonly kind: "taken" };

export interface CrewTry {
  /** Its own app (`own`), or the Mate's dev service (`dev`): what the menu's line says it opens. */
  readonly where: "own" | "dev";
  readonly state: CrewTryState;
}

export function crewTryOf(
  host: CrewHost | undefined,
  crewmate: Pick<Crewmate, "handle" | "lane" | "host" | "app">,
): CrewTry | null {
  if (crewmate.lane === null || crewmate.host === null) return null;
  const app = crewmate.app;
  if (
    host !== undefined &&
    host.crewPorts.length > 0 &&
    app !== null &&
    app.port !== null &&
    app.state !== "none"
  ) {
    return { where: "own", state: { kind: app.state } };
  }
  if (host === undefined) return { where: "dev", state: { kind: "taken" } };
  const { state, handle } = host.claim;
  const own = handle === crewmate.handle;
  if (own && state === "held") return { where: "dev", state: { kind: "shown" } };
  if (own && state === "starting") return { where: "dev", state: { kind: "showing" } };
  if (state === "none" || state === "requested") return { where: "dev", state: { kind: "show" } };
  return { where: "dev", state: { kind: "taken" } };
}

/**
 * Why nothing can be opened now, said beside the press that is off: its work answers at no address
 * yet, dev shows another crewmate's work, or — showing on dev being a turn of the crewmate's own —
 * its turn is running.
 */
export type CrewTryOff = "no-address" | "dev-taken" | "working";

/**
 * What a press does: open the address, run the app or show the copy on dev
 * and open it once it can, or wait for a copy already on its way; `off` with
 * why where nothing can be opened.
 */
type CrewTryPress =
  | { readonly kind: "open"; readonly address: AppAddress }
  | { readonly kind: "run" }
  | { readonly kind: "show" }
  | { readonly kind: "wait" }
  | { readonly kind: "off"; readonly why: CrewTryOff };

export function crewTryPress(
  tries: CrewTry,
  working: boolean,
  address: AppAddress | undefined,
): CrewTryPress {
  const { state } = tries;
  switch (state.kind) {
    case "running":
    case "shown":
      return address?.open === true
        ? { kind: "open", address }
        : { kind: "off", why: "no-address" };
    case "stopped":
      return { kind: "run" };
    case "showing":
      return { kind: "wait" };
    case "show":
      return working ? { kind: "off", why: "working" } : { kind: "show" };
    case "taken":
      return { kind: "off", why: "dev-taken" };
  }
}

/** *Stop its app*: offered only while its own app runs. */
export function crewTryStops(tries: CrewTry): boolean {
  return tries.where === "own" && tries.state.kind === "running";
}

/**
 * Why its last start did not serve its work, in the person's words: its own app's start that
 * failed, or its copy that dev did not serve at its last Show on dev; `null` where neither stands.
 * A press waiting on the work settles with it.
 */
export function crewTryFailedWords(
  tries: CrewTry,
  crewmate: Pick<Crewmate, "displayName" | "app" | "showFailure">,
): string | null {
  if (tries.where === "dev") return crewShowFailedWords(crewmate);
  const app = crewmate.app;
  return app?.state === "stopped" && app.failure !== undefined
    ? crewAppFailedWords(crewmate.displayName, app.failure)
    : null;
}

/** What a press waits on, as the crew's feed reads it now. */
export interface CrewTryWait {
  /** Its start is on its way, or its work runs and its address does not answer yet. */
  readonly underWay: boolean;
  /** Why it will not open, in the person's words; `null` where nothing says so. */
  readonly failure: string | null;
}

/**
 * A press's wait, by its owner's own record and never a clock: the Show-on-dev request the Mate
 * holds for the crewmate, or its own app's start. `underWay` once and then not, with no failure and
 * nothing to open, is a start that ended (`crewTryEndedWords`).
 */
export function crewTryWait(
  tries: CrewTry,
  crewmate: Pick<Crewmate, "handle" | "displayName" | "app" | "showFailure">,
  host: Pick<CrewHost, "host" | "claim"> | undefined,
  attention: ReadonlyArray<Pick<CrewAttention, "kind" | "handle" | "taskId" | "text">>,
): CrewTryWait {
  const claim = tries.where === "dev" ? host?.claim : undefined;
  const asked = claim?.handle === crewmate.handle ? claim : undefined;
  const runs = tries.state.kind === "running" || tries.state.kind === "shown";
  // An app's start the Mate gave up on says so as a row of its own, not as the app's failure.
  const gaveUp =
    tries.where === "own" && !runs
      ? attention.find(
          (row) =>
            row.kind === "interrupted" && row.handle === crewmate.handle && row.taskId === null,
        )
      : undefined;
  return {
    underWay:
      runs ||
      tries.state.kind === "showing" ||
      (asked?.state === "requested" && asked.refusal === undefined),
    failure:
      crewTryFailedWords(tries, crewmate) ??
      (asked?.refusal === undefined
        ? (gaveUp?.text ?? null)
        : crewTryEndedWords(asked.refusal, crewmate.displayName, host?.host)),
  };
}
