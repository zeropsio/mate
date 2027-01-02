/**
 * A release as the card its button in the conversation's head opens: the same release the sheet
 * shows (`ZeropsReleaseReview`), read, held and pressed by the same rules, in the room of a
 * popover. Offered, it says what goes live and where and is released by a slide; on its way, the
 * slid track says what it does and how far, its steps folded over it; live, what shipped. From the
 * offer until it is live the card keeps its height and its list its place. What the card has no shape of its own for (values production lacks,
 * a refusal, a release that stopped) stands in the sheet's own words and presses.
 */
import type { ReleaseCardLine } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { RollbackPlan } from "@t3tools/shared/hqRelease";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { ChevronRightIcon, SettingsIcon } from "lucide-react";
import { createContext, use, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { InlineFold } from "~/components/ui/opens";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { Dot } from "~/components/ui/dot";
import { Separator } from "~/components/ui/separator";
import { Skeleton } from "~/components/ui/skeleton";
import { SlideGo, type SlideGoRun } from "~/components/ui/slide-go";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { ReleaseSheetServicePlan } from "~/zerops/releaseSheet.logic";
import type { ReleaseAskPress } from "~/zerops/useReleaseAsk";

/** How a release is drawn: its sheet, or the card its button opens, with where its foot leads. */
export type ReleaseLook =
  | { readonly kind: "sheet" }
  | {
      readonly kind: "card";
      readonly onAll: (() => void) | undefined;
      /** Under its title: whether the reader can release, or the version and what Production took. */
      readonly line?: ReleaseCardLine | null | undefined;
      /** The reader's presses about asking for this release, where there are any. */
      readonly ask?: ReleaseAskPress | undefined;
    };

export const ReleaseLookContext = createContext<ReleaseLook>({ kind: "sheet" });

export const useReleaseLook = () => use(ReleaseLookContext);

/**
 * Set where the card stands under a head of its own (the work panel's release tray), which says
 * how the release stands: the card draws no title there and puts its settings press in `actions`.
 */
export const ReleaseTrayContext = createContext<{
  readonly actions: HTMLElement | null;
  /** Its release was just sent: the head says it runs before HQ's gate does. */
  readonly onSent: (sent: SentRelease | undefined) => void;
  /** Its review found what holds the release: the head says so instead of HQ's offer. */
  readonly onHeld: (held: boolean) => void;
} | null>(null);

/** A release sent from the card: the version it makes, and what Production runs until it is live. */
export interface SentRelease {
  readonly tag: string;
  readonly runs: string | null;
  /** Production is a Git repository: what runs there is not ours to say. */
  readonly pushes?: true;
}

/**
 * A release's list heading: its changes and what they do, and with the list showing only the
 * reader's own, their share ("1 of 3 is yours"), and where they would release it, that all of it still
 * goes together ("· all 3 go live").
 */
function share(
  changes: number,
  yours: number,
  onlyYours: boolean,
  does: string,
  together = false,
): string {
  if (onlyYours) {
    const mine = `${String(yours)} of ${String(changes)} ${oneOrMany(yours, "is", "are")} yours`;
    return together ? `${mine} · all ${String(changes)} ${does}` : mine;
  }
  return `${countWords(changes, "change")} ${does}${yours > 0 && yours === changes ? " · all yours" : ""}`;
}

export const RELEASE_CARD_WORDS = {
  settings: "Release settings",
  version: "Version number",
  /** The line named a few who can release and counted the rest: the whole list, one press away. */
  everyone: (count: number) => `See all ${count}`,
  fewer: "Show fewer",
  /** Where who releases is chosen, shown only to an Owner or Admin, who choose it there. */
  where: "Set who releases in",
  access: "Access",
  title: {
    // The same for every reader: the line under it says whether the release is theirs to make.
    offered: "Ready to release",
    releasing: "Releasing to production",
    released: "Released to production",
    failed: "Release failed",
  },
  /**
   * What the release takes live, and how much of it is the reader's own: all of it, or, with the
   * list showing only theirs, their share of what still goes out whole.
   */
  goesLive: (changes: number, yours: number, onlyYours: boolean) =>
    share(changes, yours, onlyYours, oneOrMany(changes, "goes live", "go live"), true),
  /** What waits for a release the reader can't make: the same list, its verb not theirs. */
  waits: (changes: number, yours: number, onlyYours: boolean) =>
    share(changes, yours, onlyYours, oneOrMany(changes, "waits", "wait"), true),
  /** What a live release took; its version is the line under the title. */
  shipped: (changes: number, yours: number, onlyYours: boolean) =>
    share(changes, yours, onlyYours, "shipped"),
  /** A release that stopped: what it carries; its version is the line under the title. */
  carried: (changes: number, yours: number, onlyYours: boolean) =>
    share(changes, yours, onlyYours, "in this release"),
  /**
   * The services it makes in Production before its deploys, over their rows; where none of them was
   * made, only that the release holds them.
   */
  creates: (services: number, noneMade: boolean) =>
    `${countWords(services, "new service")} in ${noneMade ? "this release" : "Production"}`,
  /** Beside that, while one of them is or will be there: each is billed by what it uses. */
  billedByUse: "Billed by use",
  notCreated: "Not created",
  /** Under a roll back's title: the version it leaves. */
  runs: (tag: string) => `Production runs ${tag}`,
  slide: (tag: string) => `slide to release ${tag}`,
  slideSaid: (tag: string) => `Slide to release ${tag} to production`,
  busy: "Releasing…",
  /** A roll back's slide says its own act: the release Production goes back to. */
  rollBackSlide: (tag: string) => `slide to roll back to ${tag}`,
  rollBackSlideSaid: (tag: string) => `Slide to roll production back to ${tag}`,
  rollBackBusy: "Rolling back…",
  /** On the slid track while HQ still reads what goes out, past the time that takes. */
  all: "Show all releases",
  /** The card's filter over what goes out: every change, or only the reader's own. */
  whose: "Whose changes",
  allOf: (count: number) => `All ${String(count)}`,
  yoursOf: (count: number) => `Yours ${String(count)}`,
  /** While what goes out is read. */
  reading: "Reading what goes out…",
} as const;

/**
 * What a release holds, set back between its head and its foot (`bg-recess`): where it runs, what
 * goes out and what else comes of it. It scrolls, so the foot's slide stays in reach.
 */
export function ReleaseCardBody({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain bg-recess px-5 py-4 max-sm:grow">
      {children}
    </div>
  );
}

/** Its foot, on the head's ground: the slide and what it started, or whom to ask; nothing, no foot. */
export function ReleaseCardFoot({ children }: { readonly children: ReactNode }) {
  return (
    <div
      className="relative grid max-h-[70%] shrink-0 gap-3 overflow-y-auto border-t border-rule bg-card px-5 py-3.5 shadow-(--zerops-shadow-tab) empty:hidden"
      data-release-foot=""
    >
      {children}
    </div>
  );
}

/** The card's frame: its title with a line under it, then its parts, the last one its foot. */
export function ReleaseCardFrame({
  title,
  titleId,
  line,
  live = false,
  action,
  foot,
  children,
}: {
  readonly title: ReactNode;
  readonly titleId?: string | undefined;
  readonly line?: ReactNode;
  /** It is out: the kit's success dot leads the title, as every live status in Mate. */
  readonly live?: boolean;
  /** At the title's end: the card's settings press (`ReleaseVersionMenu`). */
  readonly action?: ReactNode;
  readonly foot?: ReactNode;
  readonly children?: ReactNode;
}) {
  const tray = use(ReleaseTrayContext);
  const look = useReleaseLook();
  if (tray !== null) {
    // Its head names a few who can release; the whole list is this line's.
    const named = look.kind === "card" && look.line?.everyone !== undefined;
    return (
      <div className="flex min-h-0 w-full min-w-0 flex-col max-sm:flex-auto" data-release-card="">
        {action == null || tray.actions === null ? null : createPortal(action, tray.actions)}
        {named ? <div className="shrink-0 px-5 pt-4">{line}</div> : null}
        {children == null ? null : <Separator className="mt-4" />}
        {children}
        {foot === undefined ? null : (
          <>
            <Separator />
            {foot}
          </>
        )}
      </div>
    );
  }
  return (
    <div
      className="flex max-h-(--available-height) min-h-0 w-full min-w-0 flex-col"
      data-release-card=""
    >
      <div className="flex shrink-0 items-center gap-3 px-5 py-4 max-sm:in-[[data-slot=sheet-grab]~*]:pt-1">
        <div className="grid min-w-0 flex-1 gap-1">
          <Text
            className="flex items-center gap-2 font-medium"
            id={titleId}
            render={<h3 />}
            variant="title"
          >
            {live ? <Dot tone="success" /> : null}
            {title}
          </Text>
          {line}
        </div>
        {action}
      </div>
      {children === undefined || children === null ? null : <Separator />}
      {children}
      {foot === undefined ? null : (
        <>
          <Separator />
          {foot}
        </>
      )}
    </div>
  );
}

/**
 * The line under the card's title: who acts in the line's own ink, then what follows, muted, so
 * "You can release" and "You can't release" read first and alike in every state.
 */
export function ReleaseCardLineText({ line }: { readonly line: ReleaseCardLine }) {
  const [all, setAll] = useState(false);
  const everyone = line.everyone;
  return (
    <>
      <Text className="phone:text-line" render={<p />} variant="description">
        <span className="font-medium text-foreground">{line.who}</span>
        {/* A no-break space before each dot: a wrapped line never starts with one. */}
        {line.then === null ? null : `\u00a0· ${line.then}`}
        {everyone === undefined ? null : (
          <>
            {"\u00a0· "}
            <InlineFold
              aria-expanded={all}
              data-release-everyone=""
              onClick={() => setAll((open) => !open)}
            >
              {all ? RELEASE_CARD_WORDS.fewer : RELEASE_CARD_WORDS.everyone(everyone.length)}
            </InlineFold>
          </>
        )}
      </Text>
      {everyone === undefined || !all ? null : (
        // Everyone who can release, one per line: the line named a few and counted the rest.
        <ul className="mt-1.5 grid gap-0.5 text-muted-foreground" data-release-everyone-list="">
          {everyone.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * Where who releases is chosen, for an Owner or Admin who can't release: they choose it in the
 * project's Access (Who merges and releases). A member's line is whole without it: they can't go there.
 */
export function ReleasersWhere({ onAccess }: { readonly onAccess: () => void }) {
  return (
    <Text data-release-where="" render={<p />} variant="remark">
      {RELEASE_CARD_WORDS.where}{" "}
      <InlineButton onClick={onAccess}>{RELEASE_CARD_WORDS.access}</InlineButton>
    </Text>
  );
}

/**
 * The card's way to every release production had, as tall as the slide it follows at the card's foot,
 * with the way back to the one before it (`onRollBack`) where there is one.
 */
export function ReleaseCardAll({
  onAll,
  onRollBack,
}: {
  readonly onAll: (() => void) | undefined;
  readonly onRollBack?: { readonly label: string; readonly press: () => void } | undefined;
}) {
  return (
    <div
      className={cn(
        "flex min-h-20 shrink-0 items-center gap-2 px-5",
        onRollBack === undefined ? "justify-center" : "justify-between",
      )}
    >
      {onRollBack === undefined ? null : (
        <Button onClick={onRollBack.press} variant="secondary">
          {onRollBack.label}
        </Button>
      )}
      {onAll === undefined ? null : (
        <Button
          className={onRollBack === undefined ? undefined : "-me-3"}
          onClick={onAll}
          variant="ghost"
        >
          {RELEASE_CARD_WORDS.all}
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** What goes out, a card's rows under their one line of how much: every change, never a sample. */
export function ReleaseCardRows({
  words,
  filter,
  reading = false,
  children,
}: {
  readonly words: string | undefined;
  /** Its line is still read: a shape keeps its place. */
  readonly reading?: boolean | undefined;
  /** At the line's end: which of the rows show (`YoursFilter`). */
  readonly filter?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 shrink-0 flex-col gap-2">
      {words === undefined ? (
        reading ? (
          <div className="flex min-h-7 shrink-0 items-center pointer-coarse:min-h-10">
            <Skeleton aria-hidden="true" className="h-2.5 w-32" shape="pill" surface="card" />
          </div>
        ) : null
      ) : (
        // As tall with the filter as without it.
        <div className="flex min-h-7 shrink-0 items-center justify-between gap-3 pointer-coarse:min-h-10">
          <Text className="min-w-0" render={<h4 />} variant="heading">
            {words}
          </Text>
          {filter}
        </div>
      )}
      <Card size="rows" variant="flat">
        {children}
      </Card>
    </section>
  );
}

/**
 * The rows' one grid: each title on one edge, whoever made its change before it. On a phone the
 * title has the row's width and its number and maker stand under it (`RELEASE_TITLE`).
 */
export const RELEASE_ROWS =
  "m-0 grid list-none grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2.5 p-0 max-sm:grid-cols-[auto_minmax(0,1fr)_auto]";
export const RELEASE_ROW =
  "col-span-full grid min-h-10 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong max-sm:gap-y-1 max-sm:py-2";
/** The row's title: first on a phone, over the number and the maker. */
export const RELEASE_TITLE =
  "max-sm:order-first max-sm:col-span-2 max-sm:col-start-1 max-sm:row-start-1";

/** At most this many places stand for changes HQ has counted and not listed. */
const ROWS_HELD = 6;

/** The changes' places while HQ has not listed them: as many rows as it counted, in their size. */
export function ReleaseRowsSkeleton({ count }: { readonly count: number }) {
  return (
    <ul aria-busy="true" className={RELEASE_ROWS}>
      {Array.from({ length: Math.max(1, Math.min(count, ROWS_HELD)) }, (_, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- Places, alike and never reordered.
        <li className={RELEASE_ROW} key={index}>
          <Skeleton className="h-4.5 w-7" shape="pill" surface="card" />
          <Skeleton className="h-2.5 w-14" shape="pill" surface="card" />
          <Skeleton
            className={cn(RELEASE_TITLE, index % 2 === 0 ? "h-2.5 w-full" : "h-2.5 w-3/4")}
            shape="pill"
            surface="card"
          />
        </li>
      ))}
    </ul>
  );
}

/** The card before its release is known: the places of its list and its slide, as it will stand. */
export function ReleaseCardReading() {
  return (
    <div
      aria-busy="true"
      aria-label={RELEASE_CARD_WORDS.reading}
      className="flex min-h-0 flex-col max-sm:grow"
      role="status"
    >
      <ReleaseCardBody>
        <ReleaseCardRows reading words={undefined}>
          <ReleaseRowsSkeleton count={2} />
        </ReleaseCardRows>
      </ReleaseCardBody>
      <ReleaseCardFoot>
        <Skeleton aria-hidden="true" className="h-13" surface="card" />
      </ReleaseCardFoot>
    </div>
  );
}

export type ReleaseConfirmation =
  | {
      readonly owner: string | null | undefined;
      /** HQ's name of the review shown, which the press sends; none from an HQ that names none. */
      readonly basis: string | undefined;
      readonly hash: string;
      readonly gaps: ReleaseSheetServicePlan["vault"]["gaps"];
      readonly byHand: ReleaseSheetServicePlan["byHand"];
      readonly selection: readonly string[] | undefined;
      readonly tag: string;
    }
  | { readonly tag: string; readonly live: string | undefined; readonly plan: RollbackPlan };

/** The slide that releases, or rolls back to `tag`, then what it started, and under it what it waits on. */
export function ReleaseSlide({
  confirmation,
  tag,
  rollback = false,
  held,
  run,
  reading,
  beside,
  onRelease,
  onHeld,
}: {
  readonly tag: string;
  readonly rollback?: boolean | undefined;
  readonly confirmation?: ReleaseConfirmation | undefined;
  readonly held: boolean;
  /** Slid: what it does now, in the slide's place until it ends. */
  readonly run: SlideGoRun | undefined;
  /** What production's review still reads: said in the slide itself. */
  readonly reading?: string | undefined;
  readonly beside?: ReactNode;
  readonly onRelease: () => void;
  /** Held, a slide or a press on it: the caller says why. */
  readonly onHeld?: (() => void) | undefined;
}) {
  return (
    <div className="grid gap-4">
      <SlideGo
        confirmation={JSON.stringify(confirmation)}
        held={held}
        label={
          rollback ? RELEASE_CARD_WORDS.rollBackSlideSaid(tag) : RELEASE_CARD_WORDS.slideSaid(tag)
        }
        onGo={onRelease}
        onHeld={onHeld}
        reading={reading}
        run={run}
        words={rollback ? RELEASE_CARD_WORDS.rollBackSlide(tag) : RELEASE_CARD_WORDS.slide(tag)}
      />
      {beside == null ? null : <div className="flex justify-center">{beside}</div>}
    </div>
  );
}

/** The card's settings press beside its title: the version the slide names, set in its popup. */
export function ReleaseVersionMenu({ children }: { readonly children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            aria-label={RELEASE_CARD_WORDS.settings}
            className="self-start"
            size="icon-sm"
            variant="ghost-muted"
          />
        }
      >
        <SettingsIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup align="end" collisionPadding={8} data-zerops-surface="release-settings">
        <div className="grid gap-3">
          <PopoverTitle>{RELEASE_CARD_WORDS.version}</PopoverTitle>
          {children}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
