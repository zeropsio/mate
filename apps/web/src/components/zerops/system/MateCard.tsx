/**
 * A Mate on its project's own page: a card in a grid of four, its face large at its top, its name
 * and what it says centred under it, when it last moved at its top corner. Its foot holds the two
 * doors every place has, worded as on a place's line: Sites and Vault (`PlaceDoors`,
 * `look="card"`), a hairline between them. After its words, a change of its that waits for review,
 * as words of state and never a button; an automated Mate's, after them, what it spent this month.
 * The whole card opens its conversation: what the Mate asks is answered there and on the Board, so
 * the card carries no answer of its own. Only a verb its container needs (Start) takes a line
 * under its words.
 *
 * The owner, 2026-11-10: "why not have the sites and vault quick link also … and the review done
 * properly, if its even needed on top of some state indicator"; a door is worded, never a bare
 * icon. 2026-12-01: the cards stand tall, the face over the name, as the design draws them.
 */
import { mateDot, mateLineWords, type MateLineStanding } from "@t3tools/client-runtime/zerops";
import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { drawn } from "../projects/flowSteps";
import type { MateRowProps } from "./MateRow";
import { ChangeGlyph } from "../board/ChangeGlyph";

/** The grid of a project's Mates: `MateCard`s, then `ComingMateCard`s. */
export function MateCards({ children }: { readonly children: ReactNode }) {
  return (
    <ul
      aria-label="Mates"
      className="grid grid-cols-4 gap-3.5 max-lg:grid-cols-3 max-md:grid-cols-2 max-sm:grid-cols-1"
    >
      {children}
    </ul>
  );
}

/**
 * One card: `face` large at its top, `title` and what it says (`children`) centred under it,
 * `stamp` (when it last moved) at its top corner, `end` (a menu) at its other, `verbs` under its
 * words and `foot` (its doors) under a hairline. The face, title and words are the card's press;
 * `end`, `verbs` and `foot` are presses of their own, over it.
 */
function TallCard({
  face,
  title,
  stamp,
  children,
  end,
  verbs,
  foot,
  press,
  surface,
}: {
  readonly face: ReactNode;
  readonly title: ReactNode;
  readonly stamp?: ReactNode;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** A verb only this card has, on a line under its words. */
  readonly verbs?: ReactNode;
  readonly foot?: ReactNode;
  readonly press?: ReactElement<{ className?: string; children?: ReactNode }> | undefined;
  readonly surface: string;
}) {
  const body = (
    <>
      <span
        className="relative flex *:data-[zerops-primitive=mate-face]:size-16 [&_[data-zerops-surface=sidebar-mate-owner]]:size-6"
        data-face=""
      >
        {face}
      </span>
      <span className="flex w-full min-w-0 flex-col items-center gap-2 pt-2">
        <span className="max-w-full truncate text-typed font-medium text-foreground">{title}</span>
        {/* Two lines' room whatever it says, cut past them: every card stands as tall as the next. */}
        <span className="flex h-10 max-w-full flex-wrap items-baseline justify-center gap-x-1.5 overflow-hidden">
          {children}
        </span>
      </span>
    </>
  );
  const bodyClass = "flex w-full min-w-0 flex-col items-center text-center outline-none";
  return (
    // The kit's well is the card's ground; the press lights it from inside, edge to edge.
    <Card className="flex h-full flex-col" data-zerops-surface={surface} variant="well">
      <div className="relative flex flex-1 flex-col items-center gap-2 px-4 pt-7 pb-3.5">
        {press === undefined ? (
          <div className={bodyClass}>{body}</div>
        ) : (
          cloneElement(
            press,
            {
              className: cn(
                bodyClass,
                "cursor-pointer after:absolute after:inset-0 after:rounded-t-card after:transition-[background-color,box-shadow] after:duration-150 after:ease-out-strong hover:after:bg-item-hover focus-visible:after:ring-2 focus-visible:after:ring-ring",
              ),
              "data-face-card-press": "",
            } as object,
            body,
          )
        )}
        {stamp === undefined || stamp === null ? null : (
          <Text
            className="pointer-events-none absolute end-4 top-3 inline-flex items-center gap-1.5 whitespace-nowrap"
            variant="meta"
          >
            {stamp}
          </Text>
        )}
        {end === undefined || end === null ? null : (
          <span className="absolute end-2 top-2 z-1 flex items-center">{end}</span>
        )}
        {verbs === undefined || verbs === null ? null : (
          <span className="relative z-1 flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {verbs}
          </span>
        )}
      </div>
      {foot === undefined || foot === null ? null : (
        <span className="relative z-1 flex border-t border-border p-2">{foot}</span>
      )}
    </Card>
  );
}

/** Changes of a Mate's that wait for review: how many, and whether on the viewer. */
interface MateCardChanges {
  readonly count: number;
  readonly mine: boolean;
  /** The HQ standing row's words. When absent, the card shows the review count. */
  readonly says?: string | undefined;
}

/** How a card says its changes wait: the Board lists them. */
function changesWaitLine(count: number): string {
  return count === 1 ? "1 change to review" : `${count} changes to review`;
}

/**
 * Props: `MateRowProps` less its previews (they are behind its Sites door); `doors` (its
 * `PlaceDoors`, `look="card"`); `changes` (its changes that wait for review, where its reading
 * does not already say so); `standing` (its change's standing as HQ words it: then its one line,
 * `person` naming whom it waits for); `spent` (an automated Mate's spend this month, held whole at
 * its line's end); `actions` (a verb its container needs, never an answer).
 * Its words keep two lines' room and are cut past them, so every card is as tall as the next.
 */
export function MateCard({
  name,
  face,
  time,
  reading,
  line,
  onOpen,
  actions,
  mark,
  doors,
  changes,
  standing,
  person,
  spent,
}: Omit<MateRowProps, "parts"> & {
  readonly doors?: ReactNode;
  readonly changes?: MateCardChanges | undefined;
  readonly standing?: MateLineStanding | undefined;
  readonly person?: ((userId: string) => string | undefined) | undefined;
  readonly spent?: string | undefined;
}) {
  const stands =
    standing === undefined
      ? undefined
      : mateLineWords(
          standing,
          standing.key === "waits-for-person" ? person?.(standing.userId) : undefined,
        );
  const dot = mateDot(standing, false);
  const said = line ?? reading.text;
  return (
    <li className="grid">
      <TallCard
        face={face}
        foot={drawn(doors) ? doors : null}
        press={onOpen === undefined ? undefined : <Button onClick={onOpen} variant="bare" />}
        stamp={time}
        surface="card-mate"
        title={
          <span className="inline-flex max-w-full items-center gap-1.5 align-top">
            <span className="min-w-0 truncate">{name}</span>
            {mark}
          </span>
        }
        verbs={drawn(actions) ? actions : null}
      >
        {stands !== undefined ? (
          <MateLine
            data-zerops-surface="card-mate-changes"
            title={stands}
            tone={dot === "unread" ? undefined : dot}
          >
            {stands}
          </MateLine>
        ) : (
          <MateLine title={typeof said === "string" ? said : undefined} tone={reading.tone}>
            {said}
          </MateLine>
        )}
        {stands !== undefined || changes === undefined ? null : (
          // After its words, whole whatever they hold: the words give way, never the change.
          <MateLine
            data-zerops-surface="card-mate-changes"
            held
            tone={changes.mine ? "ink" : undefined}
          >
            <ChangeGlyph className="relative top-0.5 me-1 inline-block size-3.5" />
            {changes.says ?? changesWaitLine(changes.count)}
          </MateLine>
        )}
        {spent === undefined ? null : (
          <MateLine data-zerops-surface="card-mate-spent" held>
            · {spent}
          </MateLine>
        )}
      </TallCard>
    </li>
  );
}

/** A card's words: two lines at most, cut at the second; `held`: whole, on a line of its own if need be. */
function MateLine({
  children,
  held = false,
  tone,
  ...rest
}: {
  readonly children: ReactNode;
  readonly held?: boolean;
  readonly tone?: "muted" | "ink" | "failed" | "attention" | undefined;
} & Omit<ComponentProps<"span">, "className" | "children">) {
  return (
    <span
      {...rest}
      className={cn(
        "text-center text-body leading-5",
        held ? "flex-none whitespace-nowrap" : "line-clamp-2 min-w-0 text-pretty",
        tone === "ink"
          ? "text-foreground"
          : tone === "failed"
            ? "text-status-failed-text"
            : tone === "attention"
              ? "text-status-attention-text"
              : "text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/**
 * A Mate still being created, as a card: its face asleep, its name, one statement of how far its
 * setup has got — amber where it stopped — and its ⋯ at its first line's end. The card opens the
 * birth's own page, which says why and who can continue.
 *
 * Props: `name`; `face` (`ComingMateFace`); `line`; `stopped`; `onOpen` (its own page; `undefined`
 * where it has none yet); `menu` (its ⋯).
 */
export function ComingMateCard({
  name,
  face,
  line,
  stopped = false,
  onOpen,
  menu,
}: {
  readonly name: string;
  readonly face: ReactNode;
  readonly line: string;
  readonly stopped?: boolean;
  readonly onOpen?: (() => void) | undefined;
  readonly menu?: ReactNode;
}) {
  return (
    // Under way it is busy; stopped, nothing is coming until someone continues it.
    <li aria-busy={stopped ? undefined : true} className="grid">
      <TallCard
        end={drawn(menu) ? menu : null}
        face={face}
        press={onOpen === undefined ? undefined : <Button onClick={onOpen} variant="bare" />}
        surface="mate-coming"
        title={name}
      >
        <MateLine title={line} tone={stopped ? "attention" : undefined}>
          {line}
        </MateLine>
      </TallCard>
    </li>
  );
}
