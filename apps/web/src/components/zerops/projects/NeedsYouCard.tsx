/**
 * The overview's first card: everything that waits on the viewer, one row per press, whatever it
 * comes from — a Draft to accept, a change to merge, a Mate's question or plan, a sign-in, GitHub's
 * lost connection, a reply to read. Its rows, its count and the menu's badge are one answer
 * (`needsYouList` over `useViewerWaits`). A row opens in place to what the person decides on; its
 * press settles it there (`needsYouAct`), with the same press its chat card and its sheet make, and
 * the row leaves once its ask is answered.
 */
import { agoWords } from "@t3tools/shared/timeWords";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  GitMergeIcon,
  PackageIcon,
  SquareKanbanIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import { fadeFillOver } from "~/lib/loadFills";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import {
  NEEDS_YOU_WORD,
  WORK_PHASE_WORDS,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { useChangeAskPress, useChangeOpening } from "~/zerops/useChangeSheet";
import { useTaskMarkDone, useTaskReply } from "~/zerops/useTaskSession";
import { useAskMate } from "~/zerops/useAskMate";
import { useSendCard } from "~/zerops/useSendCard";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useMateRows } from "~/zerops/useMateRows";
import { rowAppId } from "~/zerops/mateRowFallback";
import { useTakeGiven } from "~/zerops/useTaskSourceSettings";
import { openCrewWait } from "~/zerops/waitingOpens";
import { useOpenReview } from "~/zerops/review";
import { useNowMs } from "~/zerops/useNowMs";
import { rememberOverviewAsks } from "~/zerops/overviewCardCount";
import {
  isMateWait,
  needsYouAct,
  projectWaitLabel,
  needsYouSettledWord,
  type NeedsYouEntry,
  type NeedsYouList,
  type NeedsYouListRow,
  type WaitingItem,
  type WaitingMateItem,
} from "~/zerops/waiting.logic";
import { fixRequest, waitAskers, type NeedsYouAct } from "~/zerops/waitingKinds";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Skeleton } from "../../ui/skeleton";
import { Spinner } from "../../ui/spinner";
import { StopGlyph } from "../../ui/stops";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { GitHubIcon } from "../../Icons";
import { MateFace, PersonAvatar } from "../primitives";
import { githubHoldLocation } from "../gitMirror.logic";
import { ProposalCardContainer } from "../proposal/ProposalCardContainer";
import { CardMateWrite } from "./overviewSlots";
import { CardBody, useRowCardFill } from "./ProjectCards";
import { NEEDS_CARD_W, ROW_CARD } from "./overviewLayout";

/** How long a row takes to leave, and to open: the card's one motion. */
const ROW_MS = 220;

/** How long the card waits for every read its count sums before it shows what has answered. */
const NEEDS_PATIENCE_MS = 3_000;

/** Opens a Mate's conversation by its project; `then` once it is known, as a crew's wait opens. */
type OpenMateIn = (
  projectId: string,
  then?: (thread: Parameters<typeof openCrewWait>[0]) => void,
) => void;

/** Opens a Mate's conversation, aimed or with words in its composer (`useAskMate`). */
type AskMateIn = (
  projectId: string,
  words: string,
  options: { readonly send?: boolean; readonly threadId?: string | undefined },
) => void;

/** A row's lead, title and the line under it, read once for every kind of ask. */
interface AskLook {
  readonly key: string;
  readonly lead: ReactNode;
  readonly title: string;
  readonly number: number | undefined;
  readonly place: string | undefined;
  readonly since: string | undefined;
  readonly word: string;
}

/**
 * Who wants it, leading its row: the person who asked by name, else the Mate or the crewmate that
 * asks; where nobody is named, the change's stop (`lookOf`), else what it is about.
 */
function leadOf(item: WaitingItem): ReactNode {
  const [person] = waitAskers(item);
  if (person !== undefined)
    return <PersonAvatar name={person.called} picture={person.avatarUrl} size={32} />;
  if (isMateWait(item))
    return (
      <MateFace
        mark={item.mate.chief === true}
        shape={item.mate.shape}
        size={32}
        state="needs"
        tint={item.mate.tint}
      />
    );
  switch (item.kind) {
    case "crew":
      return (
        <MateFace
          shape={item.crew.crewmate.shape}
          size={32}
          state="needs"
          tint={item.crew.crewmate.tint}
        />
      );
    case "task":
      return <MateFace shape={item.task.shape} size={32} state="needs" tint={item.task.tint} />;
    case "work":
    case "asked":
    case "held":
      return null;
    case "release":
    case "release-asked":
      return <PackageIcon aria-hidden="true" className="size-6 text-muted-foreground" />;
  }
}

/** What a row is about where nothing leads it with a face or a stop: a change, a Board's task. */
function aboutOf(item: WaitingItem): ReactNode {
  return item.kind === "asked" || item.kind === "held" ? (
    <SquareKanbanIcon aria-hidden="true" className="size-6 text-muted-foreground" />
  ) : (
    <GitMergeIcon aria-hidden="true" className="size-6 text-muted-foreground" />
  );
}

function lookOf(entry: NeedsYouEntry, row: NeedsYouListRow["row"] | undefined): AskLook {
  if (entry.kind === "hold")
    return {
      key: entry.key,
      lead: <GitHubIcon className="size-6" />,
      title: entry.hold.cause,
      number: undefined,
      place: entry.appName,
      since: undefined,
      word: entry.word,
    };
  const shown = row ?? entry.row;
  const mark = shown.mark;
  const lead =
    leadOf(entry.item) ??
    (mark === null ? (
      aboutOf(entry.item)
    ) : (
      <StopGlyph
        label={WORK_PHASE_WORDS[mark.phase]}
        size="lg"
        stop={mark.phase}
        tone={mark.tone === "failed" ? "failed" : "own"}
      />
    ));
  const { item } = entry;
  // A change keeps its number at every stop; a title HQ never told is its number already.
  const number = mark?.number ?? changeNumber(item);
  return {
    key: entry.key,
    lead,
    title: shown.title,
    number: number !== undefined && shown.title.includes(`#${String(number)}`) ? undefined : number,
    place: shown.place,
    since: entry.item.since,
    word: shown.word ?? "",
  };
}

/** A change's number, which it keeps at every stop, where the ask is a change's. */
const changeNumber = (item: WaitingItem): number | undefined =>
  item.kind === "work"
    ? item.change.number
    : isMateWait(item)
      ? item.mate.change?.number
      : undefined;

/** How many changes a hold frees, said beside its project. */
const holdCount = (entry: Extract<NeedsYouEntry, { readonly kind: "hold" }>) =>
  `${String(entry.items.length)} changes wait`;

/**
 * Where an ask is met when its press goes there (`needsYouAct`'s `go` and `take`), the one place
 * every row's press lands: the change's sheet, the release at its version, the Board's task, the
 * crewmate on its Mate's Crew tab, the GitHub connection, a given task taken in place, a failed
 * Mate asked to fix it, else the conversation that asks.
 */
function useGoTo(openMate: OpenMateIn) {
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const askToFix = useAskMateToFix();
  const takeGiven = useTakeGiven();
  const mateRows = useMateRows();
  return (entry: NeedsYouEntry, from: HTMLElement) => {
    if (entry.kind === "hold") {
      void navigate(githubHoldLocation(entry.groupId, entry.hold));
      return;
    }
    const { item } = entry;
    switch (item.kind) {
      case "release":
        return openReview(
          { kind: "release", groupId: item.release.groupId, tag: item.release.tag },
          { from },
        );
      case "release-asked":
        return openReview({ kind: "release", groupId: item.asked.groupId }, { from });
      case "work":
        return openReview(
          { kind: "change", groupId: item.change.groupId, number: item.change.number },
          { from },
        );
      case "asked":
      case "held":
        return openReview(
          { kind: "task", groupId: item.board.appId, taskId: item.board.taskId },
          { from },
        );
      case "task": {
        const { projectId, put, taskId } = item.task;
        const groupId = rowAppId(mateRows, projectId);
        // The viewer answers a task they put on the Board on its own card there.
        if (put === true && groupId !== undefined)
          return openReview({ kind: "task", groupId, taskId }, { from });
        return openMate(projectId);
      }
      case "crew":
        return openMate(item.crew.projectId, (thread) => openCrewWait(thread, item.crew));
      case "change": {
        const { change } = item.mate;
        if (change !== undefined && change.signIn !== true)
          return openReview(
            { kind: "change", groupId: change.groupId, number: change.number },
            { from },
          );
        return openMate(item.mate.projectId);
      }
      case "given": {
        const { given, projectId } = item.mate;
        // A stopped Mate starts, and a signed-out one signs in, on its own page.
        if (
          given === undefined ||
          given.stopped === true ||
          given.signIn === true ||
          takeGiven === null
        )
          return openMate(projectId);
        return takeGiven(given.appId, given.taskId, projectId);
      }
      case "failed": {
        const request = fixRequest(item.mate);
        if (request === undefined) return openMate(item.mate.projectId);
        return askToFix(item.mate.projectId, request);
      }
      case "question":
      case "plan":
      case "sign-in":
      case "replied":
      case "send":
        return openMate(item.mate.projectId);
    }
  };
}

/**
 * The card. `list` is Needs you as its rows draw it; `whole` says every read it sums has answered:
 * until then its rows stand in, so the list fills once and its count never climbs while it loads.
 */
export function NeedsYouCard({
  list,
  whole,
  openMate,
}: {
  readonly list: NeedsYouList;
  readonly whole: boolean;
  readonly openMate: OpenMateIn;
}) {
  // One array a list: the leaving rows are worked out where it changes.
  const entries = useMemo(
    () => [...list.work, ...list.signIns.shown.map(oneOf), ...list.signIns.folded.map(oneOf)],
    [list],
  );
  const shown = useLeaving(entries);
  const [open, setOpen] = useState<string | null>(null);
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set());
  const go = useGoTo(openMate);
  const askMate = useAskMate();
  // It fills with the row's first cards (`useRowCardFill`), once every read its count sums answered,
  // or past its patience with what has answered: a read that never answers holds no card for good.
  const [waitedOut, setWaitedOut] = useState(false);
  useEffect(() => {
    if (whole) return;
    const timer = setTimeout(() => setWaitedOut(true), NEEDS_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [whole]);
  const filled = useRowCardFill("needs-you", whole || waitedOut);
  // What the next load's stand-in draws first (`OverviewCardsStandIn`).
  const drawn = filled && (entries.length > 0 || shown.length > 0);
  useEffect(() => {
    if (filled) rememberOverviewAsks(drawn);
  }, [filled, drawn]);
  if (filled && entries.length === 0 && shown.length === 0) return null;
  return (
    <section
      aria-label={NEEDS_YOU_WORD}
      className={cn(ROW_CARD, NEEDS_CARD_W)}
      data-zerops-surface="needs-you"
      role="listitem"
    >
      <Card className="min-h-0 w-full" tone={filled ? "attention" : "default"} variant="sheet">
        <div className="flex min-h-0 w-full flex-col pt-4.5 pb-2">
          <h2 className="flex h-7 flex-none items-center gap-2 px-5 text-title leading-7 font-semibold tracking-tight">
            {NEEDS_YOU_WORD}
            {filled && whole && list.count > 0 ? (
              <span
                aria-live="polite"
                className="font-normal text-status-attention-text tabular-nums"
                data-zerops-needs-count=""
              >
                {list.count}
              </span>
            ) : null}
          </h2>
          <CardBody>
            <ul className="grid gap-0.5 px-1.5 pt-1.5 pb-1" ref={filled ? fadeFillOver : undefined}>
              {filled
                ? shown.map(({ entry, leaving }) => (
                    <AskRow
                      askMate={askMate}
                      entry={entry}
                      key={entry.key}
                      leaving={leaving}
                      onGo={go}
                      onOpen={(next) => setOpen(next ? entry.key : null)}
                      onSettled={() => setSettled((now) => new Set(now).add(entry.key))}
                      open={open === entry.key}
                      settled={settled.has(entry.key)}
                    />
                  ))
                : STAND_IN_ROWS.map((width) => <AskStandIn key={width} width={width} />)}
            </ul>
          </CardBody>
        </div>
      </Card>
    </section>
  );
}

const oneOf = (row: NeedsYouListRow): NeedsYouEntry => ({
  kind: "one",
  key: row.item.key,
  ...row,
});

/** The rows' stand-ins while Needs you is read: titles of a few lengths, as asks have. */
const STAND_IN_ROWS = ["88%", "64%", "76%", "70%"] as const;

function AskStandIn({ width }: { readonly width: string }) {
  return (
    <li
      aria-hidden="true"
      className="grid grid-cols-[32px_minmax(0,1fr)] items-center gap-x-3 py-2.5 ps-3.5 pe-2"
    >
      <Skeleton className="size-7 justify-self-center" />
      <span className="grid gap-2">
        <Skeleton className="h-3" style={{ width }} />
        <Skeleton className="h-2.5 w-[38%]" />
      </span>
    </li>
  );
}

/**
 * The rows as they stand, and the ones that just left, kept in their place while they go: a row
 * whose ask was answered fades and closes up, so nothing under it jumps.
 */
function useLeaving(
  entries: ReadonlyArray<NeedsYouEntry>,
): ReadonlyArray<{ readonly entry: NeedsYouEntry; readonly leaving: boolean }> {
  // Worked out in the render that drops it, so the row never unmounts before it leaves: its
  // focus is still there to hand on (`AskRow`).
  const [last, setLast] = useState(entries);
  const [gone, setGone] = useState<ReadonlyArray<{ entry: NeedsYouEntry; at: number }>>([]);
  if (last !== entries) {
    const now = new Set(entries.map((entry) => entry.key));
    const left = prefersReducedMotion()
      ? []
      : last.flatMap((entry, at) => (now.has(entry.key) ? [] : [{ entry, at }]));
    setLast(entries);
    setGone((current) => [
      ...current.filter((row) => !now.has(row.entry.key)),
      ...left.filter((row) => !current.some((held) => held.entry.key === row.entry.key)),
    ]);
  }
  useEffect(() => {
    if (gone.length === 0) return;
    const timer = setTimeout(() => setGone([]), ROW_MS);
    return () => clearTimeout(timer);
  }, [gone]);
  const rows = entries.map((entry) => ({ entry, leaving: false }));
  for (const { entry, at } of gone) {
    if (rows.some((row) => row.entry.key === entry.key)) continue;
    rows.splice(Math.min(at, rows.length), 0, { entry, leaving: true });
  }
  return rows;
}

/** One ask: its lead, its words, its press and its opening. */
function AskRow({
  askMate,
  entry,
  open,
  leaving,
  settled,
  onOpen,
  onGo,
  onSettled,
}: {
  readonly askMate: AskMateIn;
  readonly entry: NeedsYouEntry;
  readonly open: boolean;
  readonly leaving: boolean;
  /** Its press here sent what answered it: leaving, it says so. */
  readonly settled: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly onGo: (entry: NeedsYouEntry, from: HTMLElement) => void;
  readonly onSettled: () => void;
}) {
  const act = needsYouAct(entry);
  const look = lookOf(entry, undefined);
  const asked = entry.kind === "one" && waitAskers(entry.item).length > 0;
  // Its press named with its own change or task and where it is: rows of several projects stand here.
  const label = projectWaitLabel(entry);
  const nowMs = useNowMs();
  const bodyId = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  // A change's press is mounted where the person opens or presses it: the overview reads no
  // application's detail for rows nobody acts on.
  const [armed, setArmed] = useState(false);
  const hasBody = act.body !== "none";
  // A row that leaves while it holds the focus hands it to the next row's press, else the card's.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!leaving || row === null || !row.contains(document.activeElement)) return;
    // The next row's press, else the one before it.
    const after = (sibling: Element | null): HTMLElement | null => {
      for (let at = sibling; at !== null; at = at.nextElementSibling)
        if (!at.hasAttribute("data-leaving"))
          return at.querySelector<HTMLElement>("[data-ask-press]");
      return null;
    };
    const before = (sibling: Element | null): HTMLElement | null => {
      for (let at = sibling; at !== null; at = at.previousElementSibling)
        if (!at.hasAttribute("data-leaving"))
          return at.querySelector<HTMLElement>("[data-ask-press]");
      return null;
    };
    const next = after(row.nextElementSibling) ?? before(row.previousElementSibling);
    next?.focus({ preventScroll: true });
  }, [leaving]);
  const age = look.since === undefined ? undefined : agoWords(look.since, nowMs, { style: "bare" });
  const place = [look.place, entry.kind === "hold" ? holdCount(entry) : undefined, age].filter(
    (part): part is string => part !== undefined && part !== "",
  );
  const pressOf = (from: HTMLElement) => {
    if (act.press === "open") return onOpen(!open);
    if (act.press === "change") {
      setArmed(true);
      return;
    }
    // A task given to the viewer's Mate is taken in place: the row says so as it leaves.
    if (act.press === "take") onSettled();
    onGo(entry, from);
  };
  return (
    <li
      className={cn(
        "grid rounded-control transition-[grid-template-rows,opacity] duration-200 ease-out-strong motion-reduce:transition-none",
        leaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
      )}
      data-ask={entry.key}
      data-leaving={leaving ? "" : undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        onOpen(false);
        rowRef.current?.querySelector<HTMLElement>("[data-ask-open]")?.focus();
      }}
      ref={rowRef}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="group/ask relative grid grid-cols-[32px_minmax(0,1fr)_auto_20px] items-center gap-x-3 rounded-control py-2.5 ps-3.5 pe-1.75 transition-colors duration-150 ease-out-strong has-[[data-ask-open]:hover]:bg-item-hover">
          {hasBody ? (
            <Button
              aria-controls={bodyId}
              aria-expanded={open}
              aria-label={look.title}
              className="absolute inset-0"
              data-ask-open=""
              onClick={() => onOpen(!open)}
              variant="bare"
            />
          ) : null}
          <span className="pointer-events-none grid place-items-center" aria-hidden="true">
            {look.lead}
          </span>
          <span className="pointer-events-none min-w-0">
            <span
              className={cn(
                "text-body font-medium [overflow-wrap:anywhere] [text-wrap-style:pretty]",
                // Who asks and for what stand before the thing itself: such a title is read whole.
                asked ? "line-clamp-3 max-sm:line-clamp-4" : "line-clamp-2",
                leaving && settled && "font-normal opacity-78",
              )}
            >
              {look.title}
              {look.number === undefined ? null : (
                <span className="font-normal text-muted-foreground tabular-nums">
                  {` #${String(look.number)}`}
                </span>
              )}
            </span>
            {place.length === 0 ? null : (
              <Text
                className="mt-0.5 flex gap-x-2 max-sm:flex-wrap"
                render={<span />}
                variant="meta"
              >
                {place.map((part) => (
                  <span className="min-w-0 truncate" key={part}>
                    {part}
                  </span>
                ))}
              </Text>
            )}
          </span>
          <span className="relative z-1 flex justify-end">
            {leaving && settled ? (
              <Text className="flex items-center gap-1" render={<span />} variant="remark">
                <CheckIcon aria-hidden="true" className="size-3.5 text-status-ok-text" />
                {needsYouSettledWord(look.word)}
              </Text>
            ) : act.press === "change" ? (
              <ChangeAskPress
                act={act}
                key={act.act}
                armed={armed}
                label={label}
                onPressed={onSettled}
                onPress={() => setArmed(true)}
                word={look.word}
              />
            ) : (
              <Button
                aria-expanded={act.press === "open" ? open : undefined}
                aria-label={label}
                data-ask-press=""
                onClick={(event) => pressOf(event.currentTarget)}
                size="sm"
                variant="secondary"
              >
                {look.word}
              </Button>
            )}
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none -ms-2 grid size-5 place-items-center text-muted-foreground"
          >
            {hasBody ? (
              <ChevronDownIcon
                className={cn(
                  "size-4 transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
                  open && "rotate-180",
                )}
              />
            ) : null}
          </span>
        </div>
        {hasBody ? (
          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out-strong motion-reduce:transition-none",
              open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
            )}
            id={bodyId}
          >
            <div className="min-h-0 overflow-hidden" inert={!open}>
              {open || armed ? (
                <div className="grid gap-3 ps-14.5 pe-5 pt-0.5 pb-4">
                  <AskBody act={act} askMate={askMate} entry={entry} onSettled={onSettled} />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * A change's press on its row (`useChangeAskPress`, the press its chat card and the tasks panel
 * make). Before it is armed (opened or pressed) it reads nothing: pressed, it mounts the press
 * and sends it once.
 */
function ChangeAskPress({
  act,
  armed,
  word,
  label,
  onPress,
  onPressed,
}: {
  readonly act: Extract<NeedsYouAct, { readonly press: "change" }>;
  readonly armed: boolean;
  readonly word: string;
  readonly label: string;
  readonly onPress: () => void;
  readonly onPressed: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  if (!armed || !pressed)
    return (
      <Button
        aria-label={label}
        data-ask-press=""
        onClick={() => {
          setPressed(true);
          onPress();
        }}
        size="sm"
        variant="secondary"
      >
        {word}
      </Button>
    );
  return <ArmedChangePress act={act} label={label} onPressed={onPressed} word={word} />;
}

function ArmedChangePress({
  act,
  word,
  label,
  onPressed,
}: {
  readonly act: Extract<NeedsYouAct, { readonly press: "change" }>;
  readonly word: string;
  readonly label: string;
  readonly onPressed: () => void;
}) {
  const press = useChangeAskPress({ appId: act.appId, number: act.number }, act.act);
  const sent = useRef(false);
  const { press: send } = press;
  // Sent once, as it mounts: the press that armed it.
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    send();
    onPressed();
  }, [send, onPressed]);
  if (press.pending || (press.held === undefined && press.said === undefined))
    return (
      <Text
        className="flex h-7 items-center gap-1.5 px-2"
        render={<span />}
        role="status"
        variant="remark"
      >
        <Spinner aria-hidden="true" size="xs" tone="busy" />
        {word}
      </Text>
    );
  const button = (
    <Button
      aria-disabled={press.held === undefined ? undefined : true}
      aria-label={label}
      data-ask-press=""
      onClick={press.press}
      size="sm"
      variant="secondary"
    >
      {word}
    </Button>
  );
  // Why it did not go, or cannot: HQ's words, under the pointer as the tasks panel's press says them.
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{press.held ?? press.said}</TooltipPopup>
    </Tooltip>
  );
}

/** What a row opens to: the changes a hold frees, a Mate's question, its card, a reply, a Draft. */
function AskBody({
  act,
  askMate,
  entry,
  onSettled,
}: {
  readonly act: NeedsYouAct;
  readonly askMate: AskMateIn;
  readonly entry: NeedsYouEntry;
  readonly onSettled: () => void;
}) {
  if (entry.kind === "hold")
    return (
      <ul className="grid gap-1.5">
        {entry.items.map(({ item, row }) => {
          const number = row.mark?.number ?? changeNumber(item);
          return (
            <Text key={item.key} render={<li />} variant="description">
              <span>
                {row.title}
                {number === undefined ? null : (
                  <span className="tabular-nums">{` #${String(number)}`}</span>
                )}
              </span>
            </Text>
          );
        })}
      </ul>
    );
  const { item } = entry;
  if (act.body === "change" && act.press === "change")
    return <ChangeBody appId={act.appId} item={item} number={act.number} />;
  if (!isMateWait(item)) return null;
  if (act.body === "answer") return <MateAnswer askMate={askMate} item={item} />;
  if (act.body === "reply")
    return <ReplyBody askMate={askMate} item={item} onSettled={onSettled} />;
  if (act.body === "send") return <SendBody askMate={askMate} item={item} />;
  return null;
}

/** A Mate's plan or question, answered in place as its card answered it (`CardMateWrite`). */
function MateAnswer({
  askMate,
  item,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  const { mate } = item;
  return (
    <>
      {mate.text === undefined ? null : (
        <Text render={<p />} variant="description">
          {mate.text}
        </Text>
      )}
      <div className="flex flex-wrap gap-1.5">
        <CardMateWrite
          environmentId={mate.environmentId}
          lift={{ kind: item.kind === "plan" ? "plan" : "question" }}
          name={mate.name}
          onAsk={(text) => askMate(mate.projectId, text, { threadId: mate.threadId })}
          onFix={() => undefined}
          onOpen={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
          threadId={mate.threadId}
        />
      </div>
    </>
  );
}

/**
 * A Mate's question to another Mate: the card its conversation shows, with that card's Send
 * (`ProposalCardContainer`), and the way to its conversation while the card is read or where it
 * stands above what is read: a Mate that does not answer never leaves the row without a way on.
 */
function SendBody({
  askMate,
  item,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  const { mate } = item;
  const card = useSendCard(mate.environmentId, mate.threadId, mate.send?.proposalId);
  if (card != null) return <ProposalCardContainer {...card} />;
  return (
    <div className="flex flex-col items-start gap-1.5">
      {card === undefined && (
        <Skeleton
          aria-label={`Reading ${mate.name}'s question`}
          className="h-24 w-full"
          role="status"
        />
      )}
      <Button
        onClick={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
        size="sm"
        variant="secondary"
      >
        Open its conversation
      </Button>
    </div>
  );
}

/** A Mate's reply to a task the viewer took: read first, then Mark done, or written back to. */
function ReplyBody({
  askMate,
  item,
  onSettled,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
  readonly onSettled: () => void;
}) {
  const { mate } = item;
  // Its Board is read while the reply is open: the offer of Mark done is the Board's.
  const markDone = useTaskMarkDone(mate.boardTask?.appId ?? null, mate.boardTask?.taskId);
  const reply = useTaskReply(mate.environmentId, mate.threadId);
  const [marking, setMarking] = useState(false);
  return (
    <>
      {/* The reply whole, scrolling inside the row past about twelve lines. */}
      <Text
        className="max-h-60 overflow-y-auto overscroll-y-contain whitespace-pre-line [scrollbar-width:thin]"
        render={<p />}
        variant="description"
      >
        {reply ?? mate.reply ?? `${mate.name} replied in its conversation.`}
      </Text>
      <div className="flex flex-wrap gap-1.5">
        <Button
          disabled={markDone === null || marking}
          onClick={() => {
            if (markDone === null) return;
            setMarking(true);
            onSettled();
            void markDone();
          }}
          size="sm"
          variant="secondary"
        >
          {marking ? <Spinner aria-hidden="true" size="xs" tone="busy" /> : null}
          Mark done
        </Button>
        <Button
          onClick={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
          size="sm"
          variant="ghost"
        >
          Write back
        </Button>
      </div>
    </>
  );
}

/**
 * A Draft or change as its row opens to it: what its Mate said of it, its site where it runs, and
 * the way to ask for another version. Read while open, from the change's own record.
 */
function ChangeBody({
  appId,
  number,
  item,
}: {
  readonly appId: string;
  readonly number: number;
  readonly item: WaitingItem;
}) {
  const link = useMemo(() => ({ appId, number }), [appId, number]);
  const mate = isMateWait(item) ? item.mate : undefined;
  const opening = useChangeOpening(
    link,
    mate === undefined ? undefined : { projectId: mate.projectId, threadId: mate.threadId },
  );
  return (
    <>
      {opening.said === undefined ? null : (
        <Text className="line-clamp-4" render={<p />} variant="description">
          {opening.said}
        </Text>
      )}
      <div className="flex flex-wrap gap-1.5">
        {opening.address === null ? null : (
          <Button
            render={<a href={opening.address} rel="noopener noreferrer" target="_blank" />}
            size="sm"
            variant="secondary"
          >
            Open its site
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        )}
        {mate === undefined || opening.askToChange === undefined ? null : (
          <Button onClick={opening.askToChange} size="sm" variant="ghost">
            {WORK_PRESS_WORDS.change(mate.name)}
          </Button>
        )}
      </div>
    </>
  );
}
