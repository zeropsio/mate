/**
 * Setting up a person's Chief, as this tab sees it: one Create at HQ (`create-birth`, placed as the
 * person's Chief). HQ runs its birth — its project and zcp container — and registers it as the
 * person's Chief with its placement, whether this tab stays or not; from the moment HQ lists that
 * birth, the birth itself states the setup on every device (`useOwnChiefBirth`). This tab holds
 * only what comes before and after it: its Create on its way, HQ's refusal of it, and the project
 * HQ's birth made, until the person's Chief is observed there.
 *
 * A Create that stops says why; where HQ may take it yet, *Try again* sends the same Create; HQ
 * keeps one answer per birth id, so only one is ever made.
 */
import { birthStopped, type SharedBirth } from "@t3tools/client-runtime/data";
import { createRefusalWay, type NewProjectFailure } from "./newProjectBirth";

export type ChiefSetup =
  | { readonly phase: "idle" }
  | {
      readonly phase: "running";
      /** The birth HQ makes the Chief under: its Create's id. */
      readonly birthId: string;
    }
  | {
      readonly phase: "failed";
      readonly birthId: string;
      /** Why, in plain words. */
      readonly reason: string;
      readonly action: "try-again" | "start-again" | null;
    }
  /** HQ's birth made its project: the setup waits for the person's Chief to be observed there. */
  | { readonly phase: "done"; readonly birthId: string; readonly projectId: string };

export type ChiefSetupEvent =
  | { readonly type: "start"; readonly birthId: string }
  /** HQ's birth made the Chief's project. */
  | { readonly type: "made"; readonly projectId: string }
  /** HQ's birth stopped before its Chief was made: its own row says why and offers its ways on. */
  | { readonly type: "released" }
  /**
   * HQ now supplies the person's Chief; setup no longer owns its existence — even where this tab
   * never saw HQ's birth make its project (a stream down meanwhile, an answer lost).
   */
  | { readonly type: "observed"; readonly projectId: string }
  /** Its Create stopped: HQ refused it, or did not answer. */
  | { readonly type: "failed"; readonly failure: NewProjectFailure }
  /** Tried again, under another birth id where HQ keeps its refusal of the first. */
  | { readonly type: "again"; readonly birthId?: string }
  | { readonly type: "start-again" };

export const CHIEF_SETUP_IDLE: ChiefSetup = { phase: "idle" };

/** Where the setup goes on `event`; an event its state does not await changes nothing. */
export function chiefSetupAfter(setup: ChiefSetup, event: ChiefSetupEvent): ChiefSetup {
  switch (event.type) {
    case "start":
      return setup.phase === "idle" ? { phase: "running", birthId: event.birthId } : setup;
    case "made":
      // A Create HQ took though its answer never came back is made all the same.
      return setup.phase === "running" || setup.phase === "failed"
        ? { phase: "done", birthId: setup.birthId, projectId: event.projectId }
        : setup;
    case "released":
      return CHIEF_SETUP_IDLE;
    case "observed":
      // Its end, whatever this tab saw of HQ's birth on the way: *Set up Chief* is offered only to
      // a person with none, so a Chief observed now is this setup's. Once made, on its project.
      if (setup.phase === "idle") return setup;
      return setup.phase !== "done" || setup.projectId === event.projectId
        ? CHIEF_SETUP_IDLE
        : setup;
    case "failed": {
      if (setup.phase !== "running") return setup;
      const way = createRefusalWay(event.failure);
      // The Chief has no form to edit. A definite refusal can return to the setup offer.
      const action =
        way === "edit" || way === "start-again"
          ? "start-again"
          : way === "go-to-projects"
            ? null
            : "try-again";
      return { phase: "failed", birthId: setup.birthId, reason: event.failure.reason, action };
    }
    case "again":
      return setup.phase === "failed" && setup.action === "try-again"
        ? { phase: "running", birthId: event.birthId ?? setup.birthId }
        : setup;
    case "start-again":
      return setup.phase === "failed" && setup.action === "start-again" ? CHIEF_SETUP_IDLE : setup;
  }
}

/**
 * What HQ's birth of the Chief says to the setup: made once it took its project, released once it
 * stopped — its own row then says why and offers its ways on — and nothing before either.
 */
export function chiefBirthEvent(
  birth:
    | {
        readonly projectId: string | null;
        readonly state: SharedBirth["state"];
      }
    | undefined,
): Extract<ChiefSetupEvent, { readonly type: "made" | "released" }> | null {
  if (birth === undefined) return null;
  if (birthStopped(birth.state)) return { type: "released" };
  return birth.projectId === null ? null : { type: "made", projectId: birth.projectId };
}
