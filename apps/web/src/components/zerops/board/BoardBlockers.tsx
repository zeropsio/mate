/**
 * The Board's blocker band (docs/architecture/project-board.md §3.8), between the team line and
 * Needs you: what stops the project's work as a whole, the worst first, each a problem said in the
 * failed ink with its dot, why, and the one press that frees it where the reader may press it. A
 * wash card with an even hairline, never a coloured edge.
 */
import type { BoardBlockersRead } from "@t3tools/client-runtime/data/projections/work";

/** One blocker as the band draws it. */
type BlockerLine = Exclude<BoardBlockersRead, "reading">[number];

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { StateWord } from "../../ui/state-word";
import { Text } from "../../ui/text";

/** What a blocker's press does on this page, by its act and what it acts on. */
export type BlockerActs = (
  act: NonNullable<BlockerLine["press"]>["act"],
  target: BlockerLine["target"],
) => void;

export function BoardBlockers({
  blockers,
  onAct,
}: {
  readonly blockers: BoardBlockersRead;
  readonly onAct: BlockerActs;
}) {
  if (blockers === "reading" || blockers.length === 0) return null;
  return (
    <Card data-zerops-surface="board-blockers" size="sm" tone="failed" variant="wash">
      <ul className="m-0 grid min-w-0 list-none gap-3 p-0">
        {blockers.map((view) => {
          return (
            <li
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2"
              data-blocker={view.key}
              key={view.key}
            >
              <span className="grid min-w-48 flex-1 gap-0.5 max-sm:basis-full">
                <StateWord tone="danger">{view.head}</StateWord>
                {view.detail === null ? null : (
                  <Text render={<span />} variant="remark">
                    {view.detail}
                  </Text>
                )}
              </span>
              {view.press === null ? null : (
                <Button
                  onClick={() => {
                    if (view.press !== null) onAct(view.press.act, view.target);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {view.press.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
