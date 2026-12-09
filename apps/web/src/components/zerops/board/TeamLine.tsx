/**
 * The Board's team line under the pill (docs/architecture/project-board.md §5): each person with
 * work on the Board and their one status, then the team's automated Mates, each face opening its
 * Mate. Pressing a person shows only their rows (`?who=`), said under the line with Show all;
 * pressing them again shows everyone. The entries and their words are `boardTeam`'s answer, the
 * person's rows `boardWhose`'s.
 */
import type {
  BoardTeamRead,
  BoardWhose,
  TeamEntry,
} from "@t3tools/client-runtime/data/projections/work";

import { Button, InlineButton } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { StateWord } from "../../ui/state-word";
import { Text } from "../../ui/text";
import { MateFace, PersonAvatar } from "../primitives";
import type { BoardFace } from "~/zerops/useBoardTasks";

/** The line's box: as tall as a face's press, so nothing moves as it lands. */
const LINE = "flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1";

export function TeamLine({
  team,
  who,
  faceOf,
  onOpenMate,
  onWho,
}: {
  readonly team: BoardTeamRead;
  /** The person whose rows the Board shows, by Zerops user id; `null`: everyone's. */
  readonly who: string | null;
  readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
  readonly onOpenMate: (projectId: string) => void;
  /** Shows one person's rows, or everyone's again (`null`). */
  readonly onWho: (who: string | null) => void;
}) {
  // Its room is held while the rows are read: who waits on whom is said once, never taken back.
  if (team === "reading")
    return <span aria-hidden="true" className={LINE} data-zerops-surface="board-team-held" />;
  if (team.length === 0) return null;
  return (
    <span className={LINE} data-zerops-surface="board-team">
      {team.map((entry) => (
        <TeamEntryView
          entry={entry}
          faceOf={faceOf}
          key={entry.kind === "person" ? entry.userId : entry.projectId}
          onOpenMate={onOpenMate}
          onWho={onWho}
          who={who}
        />
      ))}
    </span>
  );
}

function TeamEntryView({
  entry,
  who,
  faceOf,
  onOpenMate,
  onWho,
}: {
  readonly entry: TeamEntry;
  readonly who: string | null;
  readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
  readonly onOpenMate: (projectId: string) => void;
  readonly onWho: (who: string | null) => void;
}) {
  const words = (
    // A phone keeps the faces only: the words stay for a screen reader.
    <StateWord className="max-w-56 max-sm:sr-only" tone={entry.tone}>
      {entry.words}
    </StateWord>
  );
  if (entry.kind === "person") {
    const picked = entry.userId === who;
    return (
      <Button
        aria-label={
          entry.you ? `Show your work: ${entry.words}` : `Show ${entry.name}: ${entry.words}`
        }
        aria-pressed={picked}
        className="min-w-0"
        data-pressed={picked ? "" : undefined}
        onClick={() => {
          onWho(picked ? null : entry.userId);
        }}
        shape="round"
        size="xs"
        variant="ghost"
      >
        <PersonAvatar aria-hidden="true" name={entry.name} size={20} />
        <span className="flex min-w-0 gap-1 font-medium text-foreground max-sm:sr-only">
          <span className="max-w-48 truncate">{entry.name}</span>
          {entry.you ? <span className="shrink-0">(you)</span> : null}
        </span>
        {words}
        {entry.waits === 0 ? null : (
          <Dot className="sm:hidden" tone={entry.you ? "warning" : "neutral"} />
        )}
      </Button>
    );
  }
  const face = faceOf?.(entry.projectId);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Button
        aria-label={`Open ${entry.name}`}
        onClick={() => {
          onOpenMate(entry.projectId);
        }}
        shape="round"
        size="icon-xs"
        variant="ghost"
      >
        {face === undefined ? (
          <PersonAvatar aria-hidden="true" nobody size={20} />
        ) : (
          <MateFace
            shape={face.shape}
            size={20}
            state={entry.busy ? "working" : "idle"}
            tint={face.tint}
          />
        )}
      </Button>
      <span className="font-medium text-foreground max-sm:sr-only">{entry.name}</span>
      {words}
    </span>
  );
}

/** Under the team line while one person's rows show: whose, and the way back to everyone's. */
export function ShowingLine({
  whose,
  onShowAll,
}: {
  readonly whose: BoardWhose;
  readonly onShowAll: () => void;
}) {
  return (
    <Text className="min-w-0" data-zerops-surface="board-who" render={<p />} variant="remark">
      Showing {whose.name}
      {whose.you ? " (you)" : ""} · <InlineButton onClick={onShowAll}>Show all</InlineButton>
    </Text>
  );
}
