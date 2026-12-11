/**
 * The project's ways on, as the app bar's project card and a release's sheet both draw them: the
 * version Production runs, what goes out after it, and the Board with its count.
 */
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ArrowRightIcon, SquareKanbanIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";

/** A version: one monospace chip, wherever a version stands. */
export function VersionChip({ version }: { readonly version: string }) {
  return (
    <Badge className="font-mono" render={<span translate="no" />}>
      {version}
    </Badge>
  );
}

/** What Production runs, then →: what goes out next follows it. */
export function RunsThen({ version }: { readonly version: string }) {
  return (
    <>
      <VersionChip version={version} />
      <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/70" />
    </>
  );
}

/** The Board's press, inside a full-width ghost Button: its glyph, its name, the tasks nobody has taken. */
export function BoardPressWords({ board }: { readonly board: number | null }) {
  return (
    <>
      <SquareKanbanIcon aria-hidden="true" />
      {MATE_BAR_WORDS.board}
      {board === null || board === 0 ? null : (
        <Badge className="ms-auto" count>
          {String(board)}
        </Badge>
      )}
    </>
  );
}
