/**
 * The Board's Needs you (docs/architecture/project-board.md §2, §4): what HQ asks the reader in this
 * application, between the head and Backlog. Each item points to its card in its row's own words
 * (`boardNeeds`); the presses stand in the card, never here. Nothing waits: no section at all.
 */
import type { BoardNeedsRead, NeedOnBoard } from "@t3tools/client-runtime/data/projections/work";

import { Row } from "../../ui/row";
import { StateWord } from "../../ui/state-word";
import { LaneHeading } from "../projectAutomation/BoardList";

export function BoardNeeds({
  needs,
  onOpen,
}: {
  readonly needs: BoardNeedsRead;
  /** Opens an item's card, by its Work key. */
  readonly onOpen: (key: string) => void;
}) {
  if (needs === "reading" || needs.length === 0) return null;
  return (
    <section
      aria-label="Needs you"
      className="grid min-w-0 gap-1"
      data-zerops-surface="board-needs"
    >
      <LaneHeading count={needs.length} name="Needs you" />
      <ul className="-mx-2.5 my-0 grid min-w-0 list-none p-0">
        {needs.map((need) => (
          <li className="min-w-0" key={need.key}>
            <NeedRow need={need} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NeedRow({
  need,
  onOpen,
}: {
  readonly need: NeedOnBoard;
  readonly onOpen: (key: string) => void;
}) {
  return (
    <Row
      badges={
        need.number === null ? undefined : (
          <span className="text-muted-foreground tabular-nums">{need.number}</span>
        )
      }
      meta={
        need.view.word === null ? undefined : (
          <StateWord pulse={need.view.pulse} tone={need.view.tone}>
            {need.view.word}
          </StateWord>
        )
      }
      onClick={() => {
        onOpen(need.key);
      }}
      pressable
      render={<button type="button" />}
      size="sm"
      title={need.title}
    />
  );
}
