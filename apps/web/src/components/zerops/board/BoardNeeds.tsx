/**
 * The Board's Needs you (docs/architecture/project-board.md §2, §4): what HQ asks the reader in this
 * application, between the head and Backlog. Each item points to its card in its row's own words
 * (`boardNeeds`) with one press named for what the card asks (`NeedOnBoard.act`); the act
 * itself stands in the card, never here. Nothing waits: no section at all.
 */
import type { BoardNeedsRead, NeedOnBoard } from "@t3tools/client-runtime/data/projections/work";

import { Button } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Text } from "../../ui/text";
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
        {needs.map((need, index) => (
          <li className="min-w-0" key={need.key}>
            <NeedRow first={index === 0} need={need} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A need's press, in the words of what its card asks: answer it, review it, or open it. */
function pressWords(need: NeedOnBoard): string {
  switch (need.act) {
    case "answer":
      return "Answer";
    case "review":
      return need.number === null ? "Review" : `Review ${need.number}`;
    case "open":
      return "Open";
  }
}

/**
 * One need, one line: a dot in its state's ink, its number and title with its state's words, and
 * one press that opens its card, where the act itself stands. The first need's press leads.
 */
function NeedRow({
  need,
  first,
  onOpen,
}: {
  readonly need: NeedOnBoard;
  readonly first: boolean;
  readonly onOpen: (key: string) => void;
}) {
  const open = () => {
    onOpen(need.key);
  };
  return (
    <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-card px-2.5 py-1.5 hover:bg-item-hover">
      <Dot tone={need.view.tone === "danger" ? "danger" : "warning"} />
      <Text
        className="min-w-48 flex-1 font-medium text-foreground"
        render={<p />}
        variant="description"
      >
        {need.number === null ? null : (
          <span className="text-muted-foreground tabular-nums">{need.number} · </span>
        )}
        {need.title}
        {need.view.word === null ? null : (
          <>
            {/* On a phone the state stands on its own line under the title, read whole. */}
            <span className="max-sm:hidden">{" · "}</span>
            <StateWord
              className="max-sm:flex max-sm:items-baseline"
              pulse={need.view.pulse}
              tone={need.view.tone}
              wrap="phone"
            >
              {need.view.word}
            </StateWord>
          </>
        )}
      </Text>
      <Button onClick={open} size="sm" variant={first ? "primary" : "secondary"}>
        {pressWords(need)}
      </Button>
    </div>
  );
}
