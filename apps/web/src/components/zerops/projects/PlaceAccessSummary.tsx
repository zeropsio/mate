/**
 * Who reaches one place of an app, read only: faces with their level there, and the link to
 * change it in that place's section of the app's Access tab (`#access-<projectId>`). A place's
 * own page and a grouped Mate's *Access* draw it.
 */
import type { ReactNode } from "react";

import {
  CELL_WORDS,
  type AccessTableView,
  type CellLevel,
  type columnPeople,
} from "@t3tools/client-runtime/zerops/accessTable";
import { LEVEL_MEANING } from "@t3tools/client-runtime/zerops/projectPeople";

import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PersonAvatar } from "../primitives";
import { InvitedWord } from "./ProjectAccessChips";

/** What a level means, in one line: an owner's Mate says why it stands as it does. */
const meaningOf = (level: CellLevel): string | null =>
  level === "owner" || level === "unknown" ? null : LEVEL_MEANING[level];

/** A face's hover on a place's page: what their level lets them do, and where it comes from. */
function summaryTip(
  person: NonNullable<ReturnType<typeof columnPeople>>["people"][number],
  label: string,
): string {
  const meaning = meaningOf(person.level);
  if (meaning === null) return `${label} is ${person.name}’s Mate.`;
  return [
    `${person.name}, ${CELL_WORDS[person.level]}: ${meaning}`,
    person.byDefault ? `From the organization (${person.role}).` : "Set for this place.",
  ].join(" ");
}

/** What stands for a place's people while they are read, or where they can't be. */
export function AccessUnread({ view }: { readonly view: AccessTableView }) {
  if (view.kind === "reading") return <Loading label="Reading who has access" shape="words" />;
  if (view.kind === "unreadable") return <Failure cause={view.line} size="line" />;
  return null;
}

/**
 * Who reaches one place, read only: faces with their level there, and the way to change it on the
 * app's page — a place's own page, a Mate's *Access*.
 */
export function PlaceAccessSummary({
  summary,
  unread,
  change,
}: {
  /** The column's people; `null` while they are read or can't be. */
  readonly summary: ReturnType<typeof columnPeople>;
  /** What stands for them while they are read or can't be (`AccessUnread`). */
  readonly unread: ReactNode;
  /** The link to the column on the app's page. */
  readonly change: ReactNode;
}) {
  return (
    <section
      aria-label="Who has access"
      className="grid gap-1.5 pb-3"
      data-zerops-surface="place-access"
    >
      {summary === null ? (
        unread
      ) : summary.people.length === 0 ? (
        <EmptyState size="line">Nobody has access yet.</EmptyState>
      ) : (
        <ul aria-label="Who has access" className="flex flex-wrap gap-x-4 gap-y-2">
          {summary.people.map((person) => (
            <Tooltip key={person.key}>
              <TooltipTrigger
                render={<li className="inline-flex items-center gap-1.5 text-body leading-4.5" />}
              >
                <PersonAvatar
                  className={person.pending ? "opacity-55" : undefined}
                  name={person.name}
                  picture={person.avatarUrl}
                  size={20}
                />
                <span className={person.pending ? "opacity-55" : undefined} data-part="name">
                  {person.short}
                </span>
                <span
                  className={
                    person.byDefault
                      ? "text-caption leading-4.5 font-normal text-muted-foreground"
                      : "text-caption leading-4.5 font-medium text-foreground"
                  }
                  data-part="level"
                >
                  {CELL_WORDS[person.level]}
                  {person.byDefault ? (
                    <span className="sr-only">, organization default</span>
                  ) : null}
                </span>
                {person.pending ? <InvitedWord /> : null}
              </TooltipTrigger>
              <TooltipPopup variant="rich" side="top">
                {summaryTip(person, summary.label)}
              </TooltipPopup>
            </Tooltip>
          ))}
        </ul>
      )}
      {change}
    </section>
  );
}
