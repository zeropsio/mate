// The overview's HQ standing literals, where a design flow may import them (R27): the same
// literals the units read from `standingLiterals.ts`.
import type { HqChange } from "@t3tools/shared/hqChanges";
import { HqWorkAskKind, type HqWorkRow } from "@t3tools/shared/hqWork";

export { changeWorkKey } from "@t3tools/shared/hqWork";
export {
  cutoverChangeLiterals,
  mateWorkLiterals,
  navigationOfOverviewLiteral,
  navigationStandingLiteral,
  overviewStandingLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "../standingLiterals.ts";

export function fixtureWorkAsk(
  change: Pick<HqChange, "asks" | "next" | "updatedAt">,
): HqWorkRow["ask"] {
  const move = HqWorkAskKind.literals.find((kind) => kind === change.next?.move);
  return change.asks ? { kind: move ?? "review", since: change.updatedAt } : null;
}
