/**
 * The Chief at the menu's top, and the Chief page its half opens where the person has none.
 *
 * Its half is the Chief whatever stands: its mark, "Chief", and a line only while it has
 * something to say — read the way the menu's Mate rows read their Mates (`mateLineOf`), cut to
 * what a person acts on: it works, it asks them, it waits for their sign-in, it is coming up. A
 * Chief at rest is its name alone. While it is set up, the line is its setup's; before that the
 * half offers it (`chiefTopShown`).
 */
import { birthPresentation, type SharedBirth } from "@t3tools/client-runtime/data";
import type { OwnChief } from "@t3tools/client-runtime/zerops/chief";
import type { ScopedThreadRef } from "@t3tools/contracts";

import type { MateRowSecond, MateRowState } from "../SidebarMateRow.logic";
import type { ChiefSetup } from "~/zerops/chiefSetup.logic";

/**
 * What a Chief is for, wherever it is offered: one headline and the sentence under it, and on its page
 * what stays the person's and what setting one up takes. Only what it does (zcp's `agents_chief.md`):
 * it reads no costs and no members, and it messages its person's Mates without asking.
 */
export const CHIEF_IS = {
  headline: "Your Chief leads all your Mates",
  sentence:
    "Tell it what you need. It gives the work to your Mates and comes back with one answer.",
  approval: "Restarts and access changes wait for your approval.",
  takes: "Takes about two minutes and uses your organization's credit, like any Mate.",
} as const;

/** Where the Chief's setup stands, as its row says it (`chiefSetupLine`). */
export type ChiefSetupRowState = "offer" | "running" | "stopped";

type ChiefRowLine =
  | { readonly kind: "setup"; readonly state: ChiefSetupRowState }
  /** Its Mate's own line, as the list's row would draw it. */
  | { readonly kind: "mate"; readonly second: MateRowSecond }
  | undefined;

/**
 * | the Chief                                    | its line                       |
 * | -------------------------------------------- | ------------------------------ |
 * | offered, its setup running, or stopped       | that                           |
 * | coming up                                    | its born line                  |
 * | working                                      | its step, or the dots          |
 * | asking the person                            | the question, in ink           |
 * | waiting for the person's sign-in             | that                           |
 * | anything else, or none                       | nothing: "Chief" stands alone  |
 */
export function chiefRowLine(input: {
  /** `chiefSetupLine`. */
  readonly setup: "offer" | "running" | "stopped" | null;
  /** Its listed Mate's reading (`mateLineOf`), once it is listed. */
  readonly mate: { readonly state: MateRowState; readonly second: MateRowSecond } | undefined;
}): ChiefRowLine {
  if (input.setup !== null) return { kind: "setup", state: input.setup };
  if (input.mate === undefined) return undefined;
  const { state, second } = input.mate;
  const says =
    second.kind === "coming" ||
    second.kind === "sign-in" ||
    (state === "working" && (second.kind === "reply" || second.kind === "ask")) ||
    (state === "needs" && second.kind === "reply" && second.tone === "ink");
  return says ? { kind: "mate", second } : undefined;
}

/**
 * Whether the menu's capsule holds the Chief's half: its own, its setup's, or its offer. The Chief is
 * a core part of Mate, so its place stands for everyone who may have one.
 */
export function chiefTopShown(input: {
  readonly own: OwnChief;
  /** `chiefSetupLine`. */
  readonly setup: "offer" | "running" | "stopped" | null;
}): boolean {
  return typeof input.own === "string" || input.setup !== null;
}

/** What a press on the row opens: the Chief's conversation, or the Chief page. */
export function chiefRowOpens(input: {
  readonly listed: boolean;
  readonly line: ChiefRowLine;
}): "mate" | "page" {
  return input.listed && input.line?.kind !== "setup" ? "mate" : "page";
}

export type ChiefPageView =
  /** Whose Chief it is is not known yet: the page holds its frame, saying nothing it takes back. */
  | { readonly kind: "reading" }
  /** What a Chief is, and *Set up Chief* — held, saying why, where it cannot start. */
  | { readonly kind: "offer"; readonly blocked: string | undefined }
  /** Pressed: its project is being made, by this tab's Create and then by HQ's birth of it. */
  | { readonly kind: "making"; readonly since: number | null }
  /** Its Create stopped: why, and its way on. */
  | { readonly kind: "refused"; readonly setup: Extract<ChiefSetup, { phase: "failed" }> }
  /** HQ stopped its birth, or takes back what it made, before its project stood: the birth's stage. */
  | { readonly kind: "birth"; readonly birth: SharedBirth }
  /** Its project stands: the Chief comes up there as any Mate, up to its conversation. */
  | { readonly kind: "coming"; readonly projectId: string };

const MAY_NOT_CREATE = "Only someone who may create projects in this organization can set one up.";

export function chiefPageView(input: {
  readonly own: OwnChief;
  readonly setup: ChiefSetup;
  /** When this tab pressed *Set up Chief*; `null` when it did not. */
  readonly pressedAt: number | null;
  /** HQ's open birth of the person's Chief: once listed, it says where the setup stands. */
  readonly birth: SharedBirth | undefined;
  /** The person may make the project a Chief lives in (HQ's `create_app`). */
  readonly mayCreate: boolean;
}): ChiefPageView {
  const { setup, own, birth, pressedAt } = input;
  if (birth !== undefined) {
    if (birth.projectId !== null) return { kind: "coming", projectId: birth.projectId };
    return birthPresentation(birth).step === undefined
      ? { kind: "birth", birth }
      : { kind: "making", since: pressedAt ?? birth.startedAt };
  }
  if (setup.phase === "running") return { kind: "making", since: pressedAt };
  if (setup.phase === "failed") return { kind: "refused", setup };
  if (setup.phase === "done") return { kind: "coming", projectId: setup.projectId };
  if (own === undefined) return { kind: "reading" };
  if (own !== null) return { kind: "coming", projectId: own };
  return { kind: "offer", blocked: input.mayCreate ? undefined : MAY_NOT_CREATE };
}

/**
 * The Chief's row title in two parts: the words before its noun, which give way first when the
 * menu is narrow, and the noun itself — "Chief", "Chief Mate" — which always stays whole.
 */
export function chiefNameParts(title: string): { readonly head: string; readonly noun: string } {
  const at = title.lastIndexOf("Chief");
  if (at <= 0) return { head: "", noun: title };
  return { head: title.slice(0, at).trimEnd(), noun: title.slice(at) };
}

/**
 * Where a Chief's *Overview* leads from a header it wears: the overview's cards in its
 * conversation's right panel, or the overview page where it has no conversation to hold a panel.
 */
export function chiefOverviewWay(
  threadRef: ScopedThreadRef | null,
):
  | { readonly kind: "page"; readonly to: "/zerops" }
  | { readonly kind: "panel"; readonly threadRef: ScopedThreadRef; readonly panel: "overview" } {
  return threadRef === null
    ? { kind: "page", to: "/zerops" }
    : { kind: "panel", threadRef, panel: "overview" };
}
