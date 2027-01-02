/**
 * How a project's Automation stands: whether anything of it is set up, and the one thing that
 * keeps it from taking tasks. Every surface that says it (the project's page, its Automation page,
 * the menu, the overview card, the Board's press) reads this one answer.
 *
 * Pure: no React, no store, no clock.
 */
import type { AutomatedKeyState } from "~/zerops/automatedMate.logic";

/** What is read of a project's Automation. */
export interface AutomationFacts {
  /** Its automated Mates, one still being made included. */
  readonly mates: number;
  /** Whether one of them is still being made. */
  readonly coming: boolean;
  /** Whether any of them ever had a task. */
  readonly worked: boolean;
  /** The sources that feed it by themselves, those the reader may see; the Board is always one. */
  readonly sources: number;
  /** The channels whose app the organization no longer has connected. */
  readonly disconnected: ReadonlyArray<"slack" | "discord">;
  /** Tasks waiting for a Mate to be free, as HQ counts them. */
  readonly waiting: number;
  readonly key: AutomatedKeyState;
  /** The month's budget is spent; `false` too while it is not read. */
  readonly budgetReached: boolean;
}

/** What keeps it from taking tasks: where several do, the one that stops the most. */
export type AutomationTrouble =
  | { readonly kind: "key" }
  | { readonly kind: "budget" }
  | { readonly kind: "no-mates"; readonly waiting: number }
  | { readonly kind: "source"; readonly source: "slack" | "discord" };

export type AutomationStanding =
  | { readonly kind: "none" }
  | {
      readonly kind: "set";
      readonly trouble: AutomationTrouble | null;
      /** Its Mates are up and no task ever came: what it wants is its first one. */
      readonly unused: boolean;
    };

export function automationStanding(facts: AutomationFacts): AutomationStanding {
  if (facts.mates === 0 && facts.sources === 0) return { kind: "none" };
  const trouble = troubleOf(facts);
  return {
    kind: "set",
    trouble,
    unused: trouble === null && !facts.coming && !facts.worked && facts.waiting === 0,
  };
}

function troubleOf(facts: AutomationFacts): AutomationTrouble | null {
  if (facts.key === "missing") return { kind: "key" };
  if (facts.budgetReached) return { kind: "budget" };
  if (facts.mates === 0) return { kind: "no-mates", waiting: facts.waiting };
  const [source] = facts.disconnected;
  return source === undefined ? null : { kind: "source", source };
}
