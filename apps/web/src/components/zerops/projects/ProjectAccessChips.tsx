/**
 * Who reaches a Zerops project as people chips: a face, a short
 * name and the level they have there, a hover card with who they are, and a ··· for whoever may
 * change it; then *Add access* under them, which picks people already in the organization who reach none of
 * it yet, each at Read or Full. Inviting someone new by e-mail lives on the Team page.
 *
 * A pure view: what is known of the people (`@t3tools/client-runtime/zerops/projectPeople`) and what is being changed of
 * them arrive; each choice goes back to the caller, which writes it — or, in a creation's draft,
 * keeps it.
 */
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { Link } from "@tanstack/react-router";
import {
  CogIcon,
  CrownIcon,
  EyeIcon,
  EyeOffIcon,
  LockOpenIcon,
  MoreVerticalIcon,
  PlusIcon,
} from "lucide-react";
import type { activeAccessChangeTargets } from "@t3tools/client-runtime/data";
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import { useId, useMemo, useState, type ReactNode } from "react";

import { Button } from "../../ui/button";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { EmptyState } from "../../ui/empty";
import { Row } from "../../ui/row";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PersonAvatar } from "../primitives";
import {
  ACCESS_LEVEL_LINES,
  asksFirst,
  BADGE_WORDS,
  hasNamesake,
  LEVEL_MEANING,
  personMenu,
  type AccessCandidate,
  type ChipLevel,
  type GivenLevel,
  type PersonChange,
  type ProjectPeopleView,
  type ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { Badge, type BadgeTone } from "~/components/ui/badge";
import { Loading } from "~/components/ui/loading";

import { Failure } from "~/components/ui/failure";
import { cn } from "~/lib/utils";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";
import { SectionHeader } from "~/components/ui/section";

/**
 * A creation form's *Project access*: the host draws the draft (`ProjectAccessDraft`) over what the
 * person changed, which the form holds and the creation sends.
 */
export type ProjectAccessSlot = (
  held: AccessHeld,
  /** The new Mate's name as typed, where a Mate is made: the section names it. */
  mate?: string,
  /** The section shut: its people are said in one line (`draftReach`), what was chosen kept. */
  shut?: boolean,
) => ReactNode;

/**
 * Whose access a person changed in a creation's access section, held by the form above it: kept
 * while the section is not drawn (the Mate's edit on the New project page).
 */
export interface AccessHeld {
  readonly chosen: ReadonlyArray<AccessChange>;
  readonly choose: (changes: ReadonlyArray<AccessChange>) => void;
}

/** A choice from a person's ···: a level, or the way out. */
export type AccessChoice = GivenLevel | NonNullable<PersonChange["end"]>;

/** Where a person's own Team page is, by membership id: the chip's face leads there. */
type PersonPageLink = (clientUserId: string) => boolean;

/** Someone picked in *Add access*, at the level ticked for them. */
export interface AccessPick {
  readonly candidate: AccessCandidate;
  readonly level: GivenLevel;
}

interface ProjectAccessChipsProps {
  readonly view: ProjectPeopleView;
  /** The section's name, and the list's. */
  readonly label?: string;
  /** Drawn as a card section with its own heading; `false` where the host names it. */
  readonly heading?: boolean;
  /** The section's anchor: a place's own page links to it (`#access-<projectId>`). */
  readonly id?: string;
  /** People whose access HQ is changing anywhere in the organization. */
  readonly activeChanges?: ReturnType<typeof activeAccessChangeTargets>;
  /** What a change's refusal said, by chip key; `add` for adding people. */
  readonly troubles?: Readonly<Record<string, string>>;
  /** A menu choice; absent, nobody's access is changed from here. */
  readonly onChoose?: (person: ProjectPerson, choice: AccessChoice) => void;
  /** People added; absent, nobody is added from here. */
  readonly onAdd?: (picks: ReadonlyArray<AccessPick>) => void;
  /** Adding is under way. */
  readonly adding?: boolean;
  /** Whether a chip's face leads to that person's Team page; absent, none does. */
  readonly personPage?: PersonPageLink;
  /** One person a `Row`, a small face and the level at the row's end: the New project page's list. */
  readonly rows?: boolean;
}

/** A badge's level: a chip's, or `owner` on a project someone owns. */
type BadgeLevel = ChipLevel | "owner";

const BADGE_ICON: Readonly<Record<BadgeLevel, typeof LockOpenIcon>> = {
  owner: CrownIcon,
  full: LockOpenIcon,
  basic: CogIcon,
  read: EyeIcon,
  hidden: EyeOffIcon,
};

/** The key a refusal to add people is said under. */
export const ADD_TROUBLE = "add";

export function ProjectAccessChips({
  view,
  label = "Project access",
  heading = true,
  id,
  activeChanges,
  troubles,
  onChoose,
  onAdd,
  adding = false,
  personPage,
  rows = false,
}: ProjectAccessChipsProps) {
  const people = view.kind === "people" ? view.people : [];
  const said = Object.entries(troubles ?? {}).flatMap(([key, line]) => {
    if (key === ADD_TROUBLE) return [{ key, line }];
    const person = people.find((one) => one.key === key);
    return person === undefined ? [] : [{ key, line: `${person.name}: ${line}` }];
  });
  const addable =
    view.kind === "people" && view.invite && onAdd !== undefined && view.candidates.length > 0
      ? { candidates: view.candidates, onAdd }
      : null;
  return (
    <section
      aria-label={label}
      {...(id === undefined ? {} : { id })}
      className={heading ? CARD_SECTION : rows ? "grid gap-1.5" : "grid gap-1.5 pb-3"}
    >
      {heading ? <SectionHeader level={3} size="panel" title={label} /> : null}
      {view.kind === "reading" ? (
        <Loading count={2} label="Who has access" shape="rows" />
      ) : view.kind === "unreadable" ? (
        <Failure cause={view.line} size="line" />
      ) : (
        // A row's own 12 px inset stands outside the column, so faces and levels meet its edges.
        <ul
          aria-label={label}
          className={
            rows
              ? "-mx-3 flex flex-col"
              : view.people.some((person) => namesakeEmail(person) !== null)
                ? ACCESS_CHIPS_WIDE
                : ACCESS_CHIPS
          }
        >
          {view.people.map((person) => {
            const Person = rows ? AccessRow : AccessChip;
            return (
              <Person
                busy={activeChanges?.has(person.userId) === true}
                key={person.key}
                linked={personPage?.(person.key) === true}
                {...(onChoose === undefined
                  ? {}
                  : { onChoose: (choice: AccessChoice) => onChoose(person, choice) })}
                person={person}
              />
            );
          })}
        </ul>
      )}
      {said.map(({ key, line }) => (
        <Failure cause={line} key={key} role="alert" size="line" />
      ))}
      {/* Adding people is a quiet tool under the people, never a tile as big as one of them. */}
      {addable === null ? null : (
        // The quiet button's words share the chips' start edge.
        <span className="-ms-2.5 flex items-center gap-1">
          <AddAccess
            activeChanges={activeChanges}
            adding={adding}
            candidates={addable.candidates}
            onAdd={addable.onAdd}
          />
        </span>
      )}
    </section>
  );
}

/**
 * A section of a card: a hairline over it, its label hugging what it holds; the card's first
 * section stands at its top with none. Opened alone in a
 * dialog (`data-sections="bare"`), it stands there with no rule, named by the dialog's title.
 */
export const CARD_SECTION =
  "mt-4 grid gap-1 border-t border-rule px-1.5 pt-4 first:mt-0 first:border-t-0 first:pt-0 [[data-sections=bare]>&]:mt-0 [[data-sections=bare]>&]:border-t-0 [[data-sections=bare]>&]:pt-0 [[data-sections=bare]>&>[data-slot=section-header]]:hidden";

/**
 * Who reaches a project, as people chips: as many columns of at least 168 px as fit (232 px for
 * `wide` chips, a person's projects, whose names are longer).
 */
const ACCESS_CHIPS = "mt-0.5 grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2";
export const ACCESS_CHIPS_WIDE =
  "mt-0.5 grid grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-2";

/** A chip: a pill lifted off its card, its face and words, a ⋮ where it has a menu. */
export function accessChip(menu: boolean): string {
  return cn(
    "grid min-h-12 grid-cols-[minmax(0,1fr)] items-center rounded-full bg-foreground/4 px-1.5",
    menu && "grid-cols-[minmax(0,1fr)_auto] pe-1",
  );
}

/** A chip's face and words: a 32 px face, then its name over its level. */
export const ACCESS_CHIP_WHO =
  "grid min-w-0 cursor-default grid-cols-[32px_minmax(0,1fr)] items-center gap-x-2.5";
export const ACCESS_CHIP_TEXT = "grid min-w-0 justify-items-start gap-y-0.75";
export const ACCESS_CHIP_NAME = "max-w-full text-body leading-4 font-medium text-foreground";

/** A line of a chip's hover card. */
const HOVER_LINE = "text-caption leading-4 text-muted-foreground";

/** An access picker's parts, in its popover: the search, the list, the foot (under a Separator). */
export const PICK_SEARCH = "px-3 pt-3 pb-2";
export const PICK_LIST = "grid max-h-72 overflow-y-auto px-1.5 pb-1.5";
export const PICK_FOOT = "grid px-3 pt-2.5 pb-3";

/** The level a chip holds, as a small badge: an icon and a word. */
const BADGE_TONE: Readonly<Record<BadgeLevel, BadgeTone>> = {
  owner: "success",
  full: "success",
  basic: "info",
  read: "neutral",
  hidden: "neutral",
};

/** A person's access on a project, as a Badge: its mark and its word; Saving… while it changes. */
export function AccessBadge({ level, busy = false }: { level: BadgeLevel; busy?: boolean }) {
  const Icon = BADGE_ICON[level];
  return (
    <Badge data-part="badge" tone={busy ? "neutral" : BADGE_TONE[level]}>
      {busy ? null : <Icon aria-hidden="true" />}
      {busy ? "Saving…" : level === "owner" ? "Owner" : BADGE_WORDS[level]}
    </Badge>
  );
}

interface AccessPersonProps {
  readonly person: ProjectPerson;
  readonly busy: boolean;
  /** The face leads to the person's own Team page. */
  readonly linked: boolean;
  readonly onChoose?: (choice: AccessChoice) => void;
}

/** Beside a level until the person joins: they have it, and cannot get in yet. */
export function InvitedWord() {
  return (
    <Text render={<span />} variant="meta">
      Invited
    </Text>
  );
}

/** The e-mail that alone tells two people of one name apart (`tellApart`), said under the name. */
const namesakeEmail = (person: ProjectPerson): string | null =>
  !person.creator && person.short === person.email && person.short !== person.name
    ? person.email
    : null;

/** A pill in the chips' grid: a 32 px face, the short name over the level, then the ⋮. */
function AccessChip({ person, busy, linked, onChoose }: AccessPersonProps) {
  const change = person.change;
  const email = namesakeEmail(person);
  const { choose, asking } = useAskFirst(person, busy, onChoose);
  return (
    <li
      className={cn(
        accessChip(change !== null && onChoose !== undefined),
        email !== null && "py-1.5",
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            linked ? (
              // The face leads to the person's own Team page.
              <Link
                className={cn(
                  ACCESS_CHIP_WHO,
                  "group/who cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  person.pending && "opacity-55",
                )}
                params={{ clientUserId: person.key }}
                to="/settings/team/$clientUserId"
              />
            ) : (
              <span className={cn(ACCESS_CHIP_WHO, person.pending && "opacity-55")} />
            )
          }
        >
          <PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />
          <span className={ACCESS_CHIP_TEXT}>
            <span
              // A name said whole, where two shorten to one, wraps: its end tells them apart.
              className={cn(
                ACCESS_CHIP_NAME,
                "wrap-anywhere underline-offset-2 group-hover/who:underline",
              )}
              data-part="name"
            >
              {person.creator ? "You" : email === null ? person.short : person.name}
            </span>
            {email === null ? null : (
              <Text className="max-w-full truncate" render={<span />} variant="meta">
                {email}
              </Text>
            )}
            <span className="flex items-center gap-1.5">
              <AccessBadge busy={busy} level={person.level} />
              {person.pending ? <InvitedWord /> : null}
            </span>
          </span>
        </TooltipTrigger>
        <TooltipPopup variant="rich" side="bottom">
          <HoverCard person={person} />
        </TooltipPopup>
      </Tooltip>
      {change === null || onChoose === undefined ? null : (
        <ChipMenu busy={busy} change={change} name={person.name} onChoose={choose} />
      )}
      {asking}
    </li>
  );
}

/**
 * One person a row (the kit's `Row`, as the *Add people* card's found people): a 20 px face, the
 * short name with who they are on hover, and the level and the ⋮ at the row's end. An invitation's
 * face and name are dimmed; its level and menu stay at full ink.
 */
function AccessRow({ person, busy, linked, onChoose }: AccessPersonProps) {
  const change = person.change;
  const { choose, asking } = useAskFirst(person, busy, onChoose);
  const dim = person.pending ? "opacity-55" : undefined;
  const email = namesakeEmail(person);
  return (
    <Row
      control={
        <>
          {person.pending ? <InvitedWord /> : null}
          <AccessBadge busy={busy} level={person.level} />
          {change === null || onChoose === undefined ? null : (
            <ChipMenu
              busy={busy}
              change={change}
              name={person.name}
              onChoose={choose}
              size="icon-xs"
            />
          )}
          {asking}
        </>
      }
      lead={
        <span className={cn("flex", dim)}>
          <PersonAvatar name={person.name} picture={person.avatarUrl} size={20} />
        </span>
      }
      // 36 px a row: the list reads as one column, denser than the kit's 44 px rows.
      className="min-h-9 py-1"
      line={email}
      render={<li />}
      size="sm"
      titleWraps
      title={
        <Tooltip>
          <TooltipTrigger
            render={
              linked ? (
                <Link
                  className="underline-offset-2 hover:underline"
                  params={{ clientUserId: person.key }}
                  to="/settings/team/$clientUserId"
                />
              ) : (
                <span className="cursor-default" />
              )
            }
          >
            <span className={dim} data-part="name">
              {person.creator ? "You" : email === null ? person.short : person.name}
            </span>
          </TooltipTrigger>
          <TooltipPopup variant="rich" side="bottom">
            <HoverCard person={person} />
          </TooltipPopup>
        </Tooltip>
      }
    />
  );
}

/**
 * A choice from a person's ⋮, asked first where it takes the viewer's own access down: `choose`
 * for the menu, and `asking`, the question, to draw beside it.
 */
function useAskFirst(
  person: ProjectPerson,
  busy: boolean,
  onChoose: ((choice: AccessChoice) => void) | undefined,
) {
  const change = person.change;
  const [asked, setAsked] = useState<AccessChoice | null>(null);
  const choose = (choice: AccessChoice) => {
    if (change !== null && asksFirst(change, choice)) setAsked(choice);
    else onChoose?.(choice);
  };
  const asking =
    change?.selfLower === undefined ? null : (
      <ConfirmDialog
        onOpenChange={(open) => {
          if (!open) setAsked(null);
        }}
        disabled={busy}
        open={asked !== null}
        title={change.selfLower.title}
        description={change.selfLower.description}
        confirm="Give it up"
        tone="destructive"
        onConfirm={() => {
          if (asked !== null) onChoose?.(asked);
          setAsked(null);
        }}
      />
    );
  return { choose, asking };
}

/** Who someone is: full name, e-mail and role — then what they may do here. */
function HoverCard({ person }: { readonly person: ProjectPerson }) {
  return (
    <div className="grid min-w-45 gap-0.5 px-0.5 py-1 text-left">
      <span className="text-body leading-4.5 font-semibold">{person.name}</span>
      {person.email === null || person.email === person.name ? null : (
        <span className={HOVER_LINE}>{person.email}</span>
      )}
      <span className={HOVER_LINE}>
        {[person.role, ...(person.pending ? ["invited, not joined yet"] : [])].join(" · ")}
      </span>
      {person.line === "" ? null : <span className={HOVER_LINE}>{person.line}</span>}
      <span className={HOVER_LINE}>
        {BADGE_WORDS[person.level]}:{" "}
        {LEVEL_MEANING[person.level === "hidden" ? "none" : person.level]}
      </span>
      {person.note === null ? null : <span className={HOVER_LINE}>{person.note}</span>}
    </div>
  );
}

/** A person's ⋮: the levels they may be given, theirs checked, then the way out. */
function ChipMenu({
  change,
  name,
  busy,
  onChoose,
  size = "icon-sm",
}: {
  readonly change: PersonChange;
  readonly name: string;
  readonly busy: boolean;
  readonly onChoose: (choice: AccessChoice) => void;
  /** A row's ⋮ is its line's height (`icon-xs`); a chip's, the pill's (`icon-sm`). */
  readonly size?: "icon-xs" | "icon-sm";
}) {
  const entries = personMenu(change);
  const actions = entries.flatMap((entry) => (entry.kind === "action" ? [entry] : []));
  const levels = entries.flatMap((entry) => (entry.kind === "level" ? [entry] : []));
  const end = entries.find((entry) => entry.kind === "end");
  const held = levels.find((entry) => entry.checked)?.level ?? "";
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Change ${name}'s access`}
        disabled={busy}
        render={<Button size={size} variant="ghost" />}
      >
        <MoreVerticalIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        {actions.map((entry) => (
          <MenuItem
            disabled={busy}
            key={`${entry.choice}-${entry.label}`}
            onClick={() => onChoose(entry.choice)}
          >
            {entry.label}
          </MenuItem>
        ))}
        {levels.length === 0 ? null : (
          <MenuRadioGroup
            onValueChange={(value) => {
              if (value !== held) onChoose(value as GivenLevel);
            }}
            value={held}
          >
            {levels.map((entry) => (
              <MenuRadioItem disabled={busy} key={entry.level} value={entry.level} variant="check">
                {entry.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        )}
        {end === undefined ? null : (
          <>
            <MenuSeparator />
            <MenuItem disabled={busy} onClick={() => onChoose(end.end)} variant="destructive">
              {end.label}
            </MenuItem>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** Whether a candidate matches what was typed: their name or e-mail, any case. */
export const matches = (candidate: AccessCandidate, query: string) => {
  const needle = query.trim().toLocaleLowerCase();
  return (
    needle === "" ||
    candidate.name.toLocaleLowerCase().includes(needle) ||
    (candidate.email?.toLocaleLowerCase().includes(needle) ?? false)
  );
};

/** *Add access*: a quiet button opening the organization's people who reach none of it yet. */
export function AddAccess({
  candidates,
  activeChanges,
  adding,
  onAdd,
  label,
  empty,
}: {
  readonly activeChanges?: ReturnType<typeof activeAccessChangeTargets> | undefined;
  readonly candidates: ReadonlyArray<AccessCandidate>;
  readonly adding: boolean;
  readonly onAdd: (picks: ReadonlyArray<AccessPick>) => void;
  readonly label?: string;
  readonly empty?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
      }}
      open={open}
    >
      <PopoverTrigger
        aria-label={label}
        disabled={adding}
        render={<Button data-zerops-surface="add-access" size="sm" variant="ghost" />}
      >
        <PlusIcon aria-hidden="true" />
        {adding ? "Adding…" : "Add access"}
      </PopoverTrigger>
      <PopoverPopup align="start" padding="none" width="md">
        {open ? (
          <AddAccessPicker
            activeChanges={activeChanges}
            candidates={candidates}
            {...(empty === undefined ? {} : { empty })}
            onAdd={(picks) => {
              setOpen(false);
              onAdd(picks);
            }}
          />
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}

/** The levels *Add access* gives. */
type AddedLevel = Extract<GivenLevel, "read" | "full">;
const GIVEN_LEVELS = ["read", "full"] as const satisfies ReadonlyArray<AddedLevel>;
const LEVEL_WORDS: Readonly<Record<AddedLevel, string>> = { read: "Read", full: "Full" };

/**
 * The picker's press names what it adds: nobody yet, the one person, or how many, with their level
 * when they share one.
 */
export function addPeopleWords(picks: ReadonlyArray<AccessPick>): string {
  const [first] = picks;
  if (first === undefined) return "Pick someone to add";
  const who = picks.length === 1 ? first.candidate.name : `${picks.length} people`;
  const level = picks.every((pick) => pick.level === first.level) ? first.level : undefined;
  return level === "read" || level === "full"
    ? `Add ${who} with ${LEVEL_WORDS[level]} access`
    : `Add ${who}`;
}

/** The search, one line per person with one Read or Full choice, what each gives, and the press. */
export function AddAccessPicker({
  candidates,
  activeChanges,
  onAdd,
  empty = "Everyone here has access.",
}: {
  readonly activeChanges?: ReturnType<typeof activeAccessChangeTargets> | undefined;
  readonly candidates: ReadonlyArray<AccessCandidate>;
  readonly onAdd: (picks: ReadonlyArray<AccessPick>) => void;
  readonly empty?: string;
}) {
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<Readonly<Record<string, GivenLevel>>>({});
  const shown = useMemo(
    () => candidates.filter((candidate) => matches(candidate, query)),
    [candidates, query],
  );
  const held = ({ userId }: AccessCandidate) => activeChanges?.has(userId) === true;
  const picks = candidates.flatMap((candidate) => {
    const level = ticked[candidate.clientUserId];
    return level === undefined ? [] : [{ candidate, level }];
  });
  // Read and Full are one choice per person: pressing the picked one again leaves them out.
  const pick = (clientUserId: string, level: string | undefined) =>
    setTicked((held) => {
      const { [clientUserId]: _was, ...rest } = held;
      return level === "read" || level === "full" ? { ...rest, [clientUserId]: level } : rest;
    });
  return (
    <div className="grid">
      <div className={PICK_SEARCH}>
        <Input
          aria-label="Search people"
          autoFocus
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder="Search by name or email…"
          size="sm"
          type="search"
          value={query}
        />
      </div>
      {shown.length === 0 ? (
        <div className="px-2.5 pb-1">
          <EmptyState size="row">
            {query.trim() === "" ? empty : `Nobody matches “${query.trim()}”.`}
          </EmptyState>
        </div>
      ) : (
        <ul aria-label="People in the organization" className={PICK_LIST}>
          {shown.map((candidate) => {
            const level = ticked[candidate.clientUserId];
            const email = hasNamesake(candidate, candidates) ? candidate.email : null;
            return (
              <Row
                control={
                  // One choice per person, its two answers the same width on every row.
                  <ToggleGroup
                    disabled={held(candidate) && level === undefined}
                    aria-label={`Access for ${candidate.name}${email === null ? "" : `, ${email}`}`}
                    className="grid grid-cols-2"
                    onValueChange={(value) => pick(candidate.clientUserId, value[0])}
                    value={level === undefined ? [] : [level]}
                  >
                    {GIVEN_LEVELS.map((given) => (
                      <Toggle className="w-12" key={given} value={given}>
                        {LEVEL_WORDS[given]}
                      </Toggle>
                    ))}
                  </ToggleGroup>
                }
                controlStays
                key={candidate.clientUserId}
                lead={
                  <PersonAvatar name={candidate.name} picture={candidate.avatarUrl} size={24} />
                }
                line={email}
                lineWraps
                picked={level !== undefined}
                render={<li />}
                size="sm"
                title={
                  <>
                    {candidate.name}
                    <span className="text-muted-foreground">
                      {" · "}
                      {candidate.pending ? `${candidate.role}, invited` : candidate.role}
                    </span>
                  </>
                }
              />
            );
          })}
        </ul>
      )}
      <Separator />
      <div className={cn(PICK_FOOT, "gap-2.5")}>
        <Text
          className="grid gap-1"
          render={<dl />}
          variant="note"
          aria-label="What Read and Full give"
        >
          {GIVEN_LEVELS.map((given) => (
            <div key={given}>
              <dt className="inline font-medium text-foreground">{LEVEL_WORDS[given]}:</dt>{" "}
              <dd className="inline">{ACCESS_LEVEL_LINES[given]}</dd>
            </div>
          ))}
        </Text>
        <Button
          disabled={picks.length === 0 || picks.some(({ candidate }) => held(candidate))}
          onClick={() => onAdd(picks)}
          size="sm"
        >
          {addPeopleWords(picks)}
        </Button>
      </div>
    </div>
  );
}

/**
 * A creation dialog's *Project access* in one line: who can open the project, in words
 * (`draftSummary`), and *Change who can open it*, which opens the people chips in place for edits;
 * *Done* folds them again. Changes made in the chips are counted on the line.
 */
export function AccessDraftFold({
  label,
  summary,
  children,
}: {
  readonly label: string;
  readonly summary: { readonly line: string; readonly changes: string | null };
  /** The people chips, drawn while the list is open. */
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <section aria-label={label} className="flex flex-col gap-1" data-zerops-surface="access-fold">
      {/* The quiet button's words end on the section's end edge. */}
      <div className="-me-2.5 flex min-h-7 items-center justify-between gap-3">
        <Label render={<h3 />}>{label}</Label>
        <Button
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          size="sm"
          variant="ghost"
        >
          {open ? "Done" : "Change who can open it"}
        </Button>
      </div>
      <Text render={<p />} variant="description" data-zerops-access="line">
        {summary.line}
        {summary.changes === null ? null : (
          <span className="text-foreground"> · {summary.changes}</span>
        )}
      </Text>
      {open ? (
        <div className="pt-2" id={listId}>
          {children}
        </div>
      ) : null}
    </section>
  );
}
