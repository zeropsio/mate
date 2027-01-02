/**
 * One card for everything a Mate asks of a person, in the conversation where it was asked, and
 * answered there, in the anatomy of the conversation's change card (`ChangeCard`): its kind's glyph,
 * the title and ··· on one head; under it, on the card's left edge, the Mate's why on one grey line,
 * what the press needs (a value's field with its hint, a picker opened by its press: `AskSecretField`,
 * `AskSteps`), what its head unfolds (`AskFacts`), and last its presses in one row (`AskFooter`). It
 * keeps that card for its whole life (`askStanding`): answered, put off or replaced, its presses turn
 * into a grey line saying what became of it, in their place. Production is said once in words on its
 * line, and is the only red: its main press. Props only: each kind's container reads its source.
 */
import {
  CalendarClockIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  EllipsisIcon,
  EyeIcon,
  FolderGit2Icon,
  GitBranchIcon,
  GlobeIcon,
  ImageIcon,
  KeyRoundIcon,
  type LucideIcon,
  MessageCircleQuestionIcon,
  MessageSquareIcon,
  PlayIcon,
  PlugIcon,
  RocketIcon,
  RotateCwIcon,
  ShieldIcon,
  SquareIcon,
  SquareKanbanIcon,
  UserRoundIcon,
  UsersIcon,
  VariableIcon,
} from "lucide-react";
import { MOTION } from "@t3tools/shared/brand";
import {
  Children,
  type ComponentType,
  Fragment,
  type MouseEvent,
  type ReactNode,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { subscribeSecond } from "~/lib/secondTicker";
import { formatWorkDuration } from "../chat/conversation.logic";
import { AskUnderRowContext, ConversationWatchContext } from "../chat/conversationWatch";
import { ReasonWords } from "../chat/ReasonWords";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Fact, Facts } from "../ui/facts";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { StepNumber, type StepNumberState } from "../ui/step-number";
import { WaitsOnYou } from "../ui/stops";
import {
  type AskState,
  type AskStateKind,
  type AskSecondPress,
  type AskWhere,
  NOT_NOW,
  askStanding,
  askWhereWords,
  productionWords,
} from "./ask.logic";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { List } from "~/components/ui/list";

import { GitHubIcon } from "../Icons";

interface AskCardProps {
  /** The ask's identity: what the indicator's row lands on. */
  readonly askId: string;
  /** Which kind of ask it is ("vault", a proposal's "service.restart"): its glyph (`ASK_KINDS`). */
  readonly kind: string;
  /** Where it acts; `null` for an ask that acts nowhere (a message, a question). */
  readonly where: AskWhere | null;
  /** A verb and its subject: what the main press does. */
  readonly title: string;
  /** The Mate's own words for why it asks: a sentence or two, bounded where they are asked and shown whole. */
  readonly why?: { readonly who: string; readonly words: string } | null | undefined;
  /** One line right under the title, saying where its work goes. */
  readonly line?: ReactNode;
  readonly state: AskStateKind;
  /** The hint of what the press needs ("Goes to the vault, not the chat"), tight under it while it waits. */
  readonly note?: ReactNode;
  /** Its kind's words where the kind's own do not fit ("Crew run"). */
  readonly label?: string | undefined;
  /** What explains it, unfolded in place by a press on its head, its ⌄ the only mark, while it waits. */
  readonly details?: ReactNode | undefined;
  /**
   * What the press needs, under the card's line while it wants someone; once told, what it became,
   * where a kind follows it on (the task a Board put made).
   */
  readonly children?: ReactNode;
  /** Its presses, or what became of it (`AskFooter`), in the card's last row. */
  readonly footer: ReactNode;
  /** Not now, under ··· on the card's head while it waits on the reader. */
  readonly onNotNow?: (() => void) | undefined;
  /** What the ··· press is called, Not now unless the ask cannot come back (`NOT_NEEDED`). */
  readonly notNowLabel?: AskSecondPress | undefined;
  /** Quiet words right after the title, on its line: what a folded card became. */
  readonly titleAfter?: ReactNode;
  /**
   * It waits on the reader, so its glyph wears their mark; absent, while its state waits. `false`
   * for a form the reader opened themselves (adding a tool).
   */
  readonly waits?: boolean | undefined;
  /**
   * Its press writes nothing into the conversation (another Mate's ask a person sends), so one who
   * reads the conversation along and may press it keeps its presses and Not now.
   */
  readonly readerPresses?: boolean | undefined;
  /**
   * While another must answer it (`othersToAnswer`), the reader still unfolds what it asks and
   * keeps Not now: a waiting ask of another Mate, whose sender must work in both projects.
   */
  readonly mayWithdraw?: boolean | undefined;
  /**
   * What it became opens over it (a put task, its sheet over the page). Its title
   * is that press, named `name` ("Open task …"), and so is the card wherever nothing else is.
   */
  readonly open?: { readonly name: string; readonly onOpen: () => void } | undefined;
}

/**
 * Each kind's glyph, saying what the card does, and its words for a screen reader before the
 * card's title: the one map of kind to glyph for every ask in the conversation.
 */
const ASK_KINDS: Readonly<
  Record<string, { readonly words: string; readonly icon: LucideIcon | ComponentType }>
> = {
  vault: { words: "Vault value", icon: KeyRoundIcon },
  mirror: { words: "GitHub", icon: GitHubIcon },
  "github-send": { words: "Send to GitHub", icon: GitHubIcon },
  origin: { words: "Where the code lives", icon: FolderGit2Icon },
  board: { words: "For the Board", icon: SquareKanbanIcon },
  start: { words: "Starting point", icon: GitBranchIcon },
  reveal: { words: "Reveal", icon: EyeIcon },
  mcp: { words: "Tool", icon: PlugIcon },
  picture: { words: "Picture", icon: ImageIcon },
  schedule: { words: "Schedule", icon: CalendarClockIcon },
  crew: { words: "Crew", icon: UsersIcon },
  persona: { words: "Persona", icon: UserRoundIcon },
  question: { words: "Question", icon: CircleHelpIcon },
  // What HQ proposes, by its proposal's kind.
  "service.restart": { words: "Restart", icon: RotateCwIcon },
  "service.start": { words: "Start", icon: PlayIcon },
  "service.stop": { words: "Stop", icon: SquareIcon },
  "env.set": { words: "Variable", icon: VariableIcon },
  "env.reveal": { words: "Reveal", icon: EyeIcon },
  "domain.add": { words: "Domain", icon: GlobeIcon },
  "access.set": { words: "Access", icon: ShieldIcon },
  "mate.message": { words: "Message", icon: MessageSquareIcon },
  "chief.message": { words: "Question for the Chief", icon: MessageCircleQuestionIcon },
  "mcp.add": { words: "Tool", icon: PlugIcon },
  "release.offer": { words: "Release", icon: RocketIcon },
};
const ANY_KIND = { words: "Ask", icon: CircleHelpIcon };

/** A kind's glyph and words (`ASK_KINDS`); an unknown kind is an ask's. */
function askKind(kind: string) {
  return ASK_KINDS[kind] ?? ANY_KIND;
}

/** A kind's glyph, for a conversation card that draws its own (`ConversationCard`'s lead). */
export function AskGlyph({ kind }: { readonly kind: string }) {
  const Icon = askKind(kind).icon;
  return <Icon />;
}

/**
 * What reads the card (the indicator's way to it) finds it by these; `data-ask-density` tells a
 * conversation's card from the turn's ask in the composer (`AskDock`).
 */
export function askMarks(props: Pick<AskCardProps, "title" | "askId" | "kind" | "state">) {
  return {
    "aria-label": props.title,
    role: "group",
    "data-ask-id": props.askId,
    "data-ask-kind": props.kind,
    "data-ask-density": "full",
    "data-ask-state": props.state,
  } as const;
}

/** Nothing to draw is no body, and no gap for one. */
function bodyOf(children: ReactNode): ReactNode | undefined {
  return Children.toArray(children).length === 0 ? undefined : children;
}

/**
 * The card in the conversation: its kind's glyph (with the reader's mark while it waits on them),
 * the title — a press that unfolds what explains it, where anything does — and ··· holding Not now;
 * under them where on production it acts and the why, what the press needs with its hint, what its
 * head unfolds, and its presses last. Told (answered, put off, replaced), it stays the same card
 * and what became of it stands where its presses stood, and what it became (the task a Board put
 * made) under its line. Under a row that says the ask (`AskUnderRowContext`) it is the same parts
 * with no frame and no title of its own, what explains it open, until it is told.
 */
export function AskCard(props: AskCardProps) {
  const { title, why, where } = props;
  const watching = use(ConversationWatchContext) && props.readerPresses !== true;
  const body = bodyOf(props.children);
  const kind = askKind(props.kind);
  const Icon = kind.icon;
  const standing = askStanding(props.state);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const underRow = use(AskUnderRowContext) && standing !== "told";

  const asking =
    standing === "asking" || (props.mayWithdraw === true && props.state === "othersToAnswer");
  const production = productionWords(where, title);
  const note = asking && props.note !== undefined && props.note !== null ? props.note : null;
  const details = asking && props.details !== null ? props.details : undefined;
  const { open } = props;
  const lines = (
    <>
      {props.line === undefined ? null : (
        <Text className="line-clamp-2" render={<p />} variant="remark">
          {props.line}
        </Text>
      )}
      {(why === null || why === undefined) && production === null ? null : (
        <Text render={<p />} variant="remark" data-ask-why>
          {production === null ? null : (
            <span className="text-foreground" data-ask-production="">
              {production}{" "}
            </span>
          )}
          {why == null ? null : <ReasonWords words={why.words} />}
        </Text>
      )}
    </>
  );
  const more =
    asking && !watching && props.onNotNow !== undefined ? (
      <NotNowMenu
        disabled={props.state === "working"}
        label={props.notNowLabel ?? NOT_NOW}
        onNotNow={props.onNotNow}
      />
    ) : undefined;
  const holds =
    body === undefined && note === null ? null : (
      // What the press needs and its hint, tight under it: one group.
      <div className="grid min-w-0 gap-1.5">
        {body === undefined ? null : <div className="grid min-w-0 gap-2 empty:hidden">{body}</div>}
        {note === null ? null : (
          <Text render={<p />} variant="note">
            {note}
          </Text>
        )}
      </div>
    );
  if (underRow)
    return (
      <AskUnderRow end={props.footer} lines={lines} marks={askMarks(props)} more={more}>
        {holds}
        {details === undefined ? null : (
          <div className="grid min-w-0 gap-2 text-body text-foreground">{details}</div>
        )}
      </AskUnderRow>
    );
  return (
    <ConversationCard
      end={props.footer}
      lines={lines}
      mark={<Icon />}
      marks={askMarks(props)}
      more={more}
      onGround={details === undefined ? open?.onOpen : undefined}
      // A folded card's title carries what it became: it stands whole, never clamped mid-answer.
      titlePresses={details !== undefined || open !== undefined || props.titleAfter !== undefined}
      title={
        <>
          <span className="sr-only">
            {props.label ?? kind.words}
            {where === null ? "" : `, ${askWhereWords(where)}`}:{" "}
          </span>
          {details !== undefined ? (
            // What explains it unfolds in place under the head, as a change card's head opens its
            // sheet: the whole head is the press, its ⌄ the only mark.
            <Button
              aria-expanded={detailsOpen}
              className="w-full text-start"
              onClick={() => setDetailsOpen((shown) => !shown)}
              variant="bare"
            >
              <span className="flex min-w-0 items-start gap-2">
                <span className="min-w-0 flex-1">{title}</span>
                <span className="flex h-6 shrink-0 items-center">
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 text-muted-foreground transition-[rotate] duration-150 motion-reduce:transition-none",
                      detailsOpen && "rotate-180",
                    )}
                  />
                </span>
              </span>
            </Button>
          ) : open === undefined ? (
            props.titleAfter === undefined ? (
              title
            ) : (
              // A narrow card breaks the address only between its parts, never mid-word.
              <span>
                {title.split(/(?<=[./])/).map((part, at) => (
                  <Fragment key={at}>
                    {at > 0 && <wbr />}
                    {part}
                  </Fragment>
                ))}
                {props.titleAfter}
              </span>
            )
          ) : (
            <Button
              aria-label={open.name}
              className="text-start"
              onClick={open.onOpen}
              variant="bare"
            >
              {title}
            </Button>
          )}
        </>
      }
      told={standing === "told"}
      waits={(props.waits ?? props.state === "waiting") && !watching}
    >
      {holds}
      {details === undefined || !detailsOpen ? null : (
        <div className="grid w-full min-w-0 gap-2 text-body text-foreground">{details}</div>
      )}
    </ConversationCard>
  );
}

/** An ask's parts under a row that says it (`AskUnderRowContext`): no frame, no title, ··· by its presses. */
export function AskUnderRow({
  children,
  end,
  lines,
  marks,
  more,
}: {
  readonly children: ReactNode;
  /** Its presses. */
  readonly end: ReactNode;
  readonly lines: ReactNode;
  readonly marks: ReturnType<typeof askMarks>;
  readonly more: ReactNode;
}) {
  return (
    <div {...marks} className="@container grid min-w-0 gap-2.5">
      <div className="grid min-w-0 gap-2 empty:hidden">{lines}</div>
      {children}
      <div className="flex min-w-0 items-center gap-2 empty:hidden">
        <div className="min-w-0 flex-1 empty:hidden">{end}</div>
        <div className="ms-auto shrink-0 empty:hidden">{more}</div>
      </div>
    </div>
  );
}

/** ··· on an ask's head, holding its second press: Not now, or Not needed. */
function NotNowMenu({
  disabled,
  label,
  onNotNow,
}: {
  readonly disabled: boolean;
  readonly label: AskSecondPress;
  readonly onNotNow: () => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={<Button aria-label="More" size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem data-ask-not-now="" onClick={onNotNow}>
          {label}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** The controls of a card, whose presses are their own: never the card's. */
const CARD_CONTROLS =
  "a, button, input, textarea, select, label, [role=button], [role=menuitem], [contenteditable=true], [data-slot=presses]";

/**
 * A press that lands on the card's ground itself: not on a control in it, not in a popup it opened
 * (whose events bubble through it), and not the end of a selection of its words. Its presses' row
 * is never ground: a disabled press takes no pointer, so a press on it lands on the row, and must
 * not open the card's place instead.
 */
function pressOnGround(event: MouseEvent<HTMLElement>): boolean {
  const card = event.currentTarget;
  const target = event.target;
  if (!(target instanceof Element) || !card.contains(target)) return false;
  const control = target.closest(CARD_CONTROLS);
  if (control !== null && card.contains(control)) return false;
  return window.getSelection()?.isCollapsed !== false;
}

/**
 * A card turning told, its presses giving way to what became of it, makes that one change in one
 * move: from the height it stood at it eases to its new one, what stands under its head fading in;
 * under reduced motion it only fades. A card drawn told is placed. `boxRef` is the card's inside,
 * `underRef` what stands under its head.
 */
function useToldEase(told: boolean) {
  const box = useRef<HTMLDivElement | null>(null);
  const under = useRef<HTMLDivElement | null>(null);
  // Its laid-out height as the browser last reported it, which an ease under way sets: what stood
  // stays until the ease ends. Read on every draw instead, each card forced a layout of the page in
  // every commit (11% of a Mate switch's press, 2026-12-21); it is read only as the card turns told.
  const stood = useRef<number | null>(null);
  const wasTold = useRef(told);
  const easing = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const node = box.current;
    if (node === null) return;
    const observer = new ResizeObserver(() => {
      if (easing.current?.playState !== "running") stood.current = node.offsetHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const node = box.current;
    if (node === null || wasTold.current === told) return;
    wasTold.current = told;
    const eased = easing.current?.playState === "running";
    const from = eased ? node.offsetHeight : stood.current;
    easing.current?.cancel();
    const to = node.offsetHeight;
    stood.current = to;
    if (from === null) return;
    const timing = { duration: MOTION.duration.base, easing: MOTION.easing.out };
    under.current?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    if (prefersReducedMotion() || Math.abs(to - from) < 1) return;
    easing.current = node.animate(
      [
        { height: `${String(from)}px`, overflow: "clip" },
        { height: `${String(to)}px`, overflow: "clip" },
      ],
      timing,
    );
  }, [told]);
  return { boxRef: box, underRef: under };
}

/**
 * The one look of a card in the conversation, an ask's, a task's and a crew's alike, in the change
 * card's anatomy (`ChangeCard`'s open card): a head of its lead (its kind's glyph, a face), its
 * title and only its own controls (···, a fold); under it, on the card's left edge, its line, then
 * what it holds, then its presses in one row, or once told what became of it, quiet, in their
 * place. A thing keeps this card for its whole life; only its row's words and presses change.
 */
export function ConversationCard({
  marks,
  mark,
  title,
  heading = false,
  more,
  lines,
  end,
  told,
  waits = false,
  onGround,
  titlePresses = onGround !== undefined,
  folded,
  children,
}: {
  /** What reads the card finds it by these (`askMarks`). */
  readonly marks?: Readonly<Record<string, string>> | undefined;
  /** Its lead: its kind's glyph (a key, a board, a plug), or a face; `null`: its title leads. */
  readonly mark: ReactNode;
  readonly title: ReactNode;
  /** Its title heads a part of the conversation (a task's chapter): a heading, not a paragraph. */
  readonly heading?: boolean;
  /** Its own controls at the head's end: ···, the fold of what it holds. Never a press. */
  readonly more?: ReactNode;
  /** Its line under the head: where it acts, the Mate's why. */
  readonly lines?: ReactNode;
  /** Its presses, or what became of it, in its last row; `null`: no row. */
  readonly end: ReactNode;
  /** The row is what became of it: quiet words where its presses stood. */
  readonly told: boolean;
  /** It waits on the reader: its lead wears their mark (`WaitsOnYou`). */
  readonly waits?: boolean;
  /**
   * A press on the card's ground, wherever no control of it stands: what its title's press opens.
   * The title is the press a keyboard reaches; the ground lights under the pointer.
   */
  readonly onGround?: (() => void) | undefined;
  /** Its title is a press (what the ground opens, or what unfolds under the head): it stands whole. */
  readonly titlePresses?: boolean;
  /**
   * What it holds folds shut (`true`) and open (`false`) under its line, its room easing in the
   * kit's height transition; absent, it always stands.
   */
  readonly folded?: boolean | undefined;
  readonly children?: ReactNode;
}) {
  const { boxRef, underRef } = useToldEase(told);
  // Each part after the head keeps its 10 px above it, inside its fold, so a shut fold leaves none.
  const holds = <div className="grid min-w-0 gap-2.5 pt-2.5 empty:hidden">{children}</div>;
  const lead = (
    <span aria-hidden="true" className="flex text-muted-foreground [&_svg]:size-4">
      {mark}
    </span>
  );
  return (
    <Card
      {...marks}
      className="@container"
      onClick={
        onGround === undefined
          ? undefined
          : (event: MouseEvent<HTMLElement>) => {
              if (pressOnGround(event)) onGround();
            }
      }
      pressable={onGround !== undefined}
      render={onGround === undefined ? undefined : <div />}
      variant="default"
    >
      <div className="grid min-w-0 px-3 py-3.5 sm:px-4" ref={boxRef}>
        {/* The head and the line it owns, 8 px apart. */}
        <div className="grid min-w-0 gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {mark === null ? null : (
              <span className="flex h-6 shrink-0 items-center">
                {waits ? <WaitsOnYou>{lead}</WaitsOnYou> : lead}
              </span>
            )}
            {heading ? (
              <Text className="line-clamp-2 min-w-0 flex-1" render={<h3 />} variant="headline">
                {title}
              </Text>
            ) : (
              // A title that is a press stands whole, so the clamp's clip never cuts its focus ring.
              <Text
                className={cn("min-w-0 flex-1", !titlePresses && "line-clamp-2")}
                render={<p />}
                variant="headline"
              >
                {title}
              </Text>
            )}
            {more === undefined ? null : (
              // Its 28 px controls stand on the title's 24 px line, never deepening the head.
              <span className="-my-0.5 flex shrink-0 items-center gap-1">{more}</span>
            )}
          </div>
          {lines === undefined ? null : (
            <div className="flex min-w-0 flex-col gap-0.5 empty:hidden">{lines}</div>
          )}
        </div>
        {/* What stands under the head: what it holds, then its row. */}
        <div className="grid min-w-0" ref={underRef}>
          {folded === undefined ? (
            holds
          ) : (
            <Collapsible open={!folded}>
              <CollapsiblePanel>{holds}</CollapsiblePanel>
            </Collapsible>
          )}
          {end === null ? null : (
            // Its presses in one row at the card's left edge, last; told, what became of it, quiet,
            // in their place and at their height, so nothing under the head moves.
            <div className="grid min-w-0 pt-2.5 has-[>:empty]:hidden">
              {told ? (
                <Text
                  className="flex min-h-8 min-w-0 flex-wrap items-center gap-2"
                  render={<div />}
                  variant="remark"
                  data-slot="presses"
                >
                  {end}
                </Text>
              ) : (
                <div
                  className="flex min-h-8 min-w-0 flex-wrap items-center gap-2 text-body"
                  data-slot="presses"
                >
                  {end}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/**
 * The ask the Mate's turn stopped on (an approval, a question), in the composer's top, in the one
 * look every ask there has (the owner's pick, "Composer Strips" S6): the asking Mate's face, where
 * it acts and what it asks in one line, a quiet line under it, the presses at the end — under
 * everything once the composer is too narrow for both, from edge to edge on a phone and a thumb's
 * height — and what it asks with under the line.
 */
export function AskDock(props: {
  /** What a screen reader calls it. */
  readonly label: string;
  /** Which ask it is, for what reads the composer's top (`data-composer-top`). */
  readonly kind: string;
  readonly face: ReactNode;
  /** What it asks, in one line. */
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  /** Its presses: the main one and Not now, or the kind's own. */
  readonly actions?: ReactNode;
  /** What it asks with: the options, a value's field. */
  readonly children?: ReactNode;
  readonly askId?: string | undefined;
  readonly state?: AskStateKind | undefined;
}) {
  return (
    <section
      aria-label={props.label}
      className="@container border-rule border-b"
      // It stands over the conversation's end and never moves it (`ChatView`).
      data-chat-composer-asks="true"
      data-composer-top={props.kind}
      data-ask-density="compact"
      data-ask-id={props.askId}
      data-ask-kind={props.kind}
      data-ask-state={props.state}
      role="group"
      tabIndex={-1}
    >
      {/* What is asked comes before its presses, for a reader and for the Tab key; the grid sets
          the presses beside the line, and under everything once the composer is too narrow. */}
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 pt-3 pe-2 pb-3 ps-4 @max-xl:grid-cols-[28px_minmax(0,1fr)]">
        <div className="col-start-1 row-start-1 grid place-items-center">{props.face}</div>
        <div className="col-start-2 row-start-1 min-w-0">
          {/* A title that folds the ask keeps its finger's room inside the clamp's clip. */}
          <p className="line-clamp-3 min-w-0 font-medium text-foreground text-line leading-4.5 @md:block @md:truncate pointer-coarse:has-data-[slot=collapsible-trigger]:-my-2.5 pointer-coarse:has-data-[slot=collapsible-trigger]:py-2.5">
            {props.title}
          </p>
          {props.detail === undefined ? null : (
            <div className="min-w-0 text-muted-foreground text-line leading-4.5">
              {props.detail}
            </div>
          )}
        </div>
        {/* A folded panel leaves it empty, and an empty row would still take the grid's gap. */}
        {props.children === undefined ? null : (
          <div className="col-start-2 -col-end-1 row-start-2 min-w-0 empty:hidden">
            {props.children}
          </div>
        )}
        {props.actions === undefined ? null : (
          <div className="col-start-3 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-1 @max-xl:col-start-2 @max-xl:-col-end-1 @max-xl:row-start-auto @max-md:col-start-1 @max-md:gap-2 @max-md:pe-2 @max-md:pt-1 pointer-coarse:[&_[data-slot=button]]:min-h-11">
            {props.actions}
          </div>
        )}
      </div>
    </section>
  );
}

export interface AskFooterProps {
  readonly state: AskState;
  /** Its press writes nothing into the conversation: a reader along who may press it keeps it. */
  readonly readerPresses?: boolean | undefined;
  /** The main press, named for its result: "Save to vault", "Set on production". */
  readonly main?:
    | {
        readonly label: string;
        readonly onPress: () => void;
        readonly disabled?: boolean;
        /** What it still reads before it can go: a spinner over its words, no line beside it. */
        readonly waitsFor?: string | undefined;
        /**
         * The press is another product's way in, in that product's own look and mark: Adobe
         * Express's button opens Express (`PictureAsk`).
         */
        readonly brand?: { readonly look: "adobe-express"; readonly mark: ReactNode };
      }
    | null
    | undefined;
  /** Its target is Production, or it stops or deletes: the main press carries the risk colour. */
  readonly destructive?: boolean;
  /** More presses after the main one, `secondary` or a quiet `ghost`: "Only Juno", "Edit". */
  readonly also?: ReactNode;
  /** The presses beside a line: Try again, Ask Petr, Open it again, Hide. */
  readonly action?: ReactNode;
}

/**
 * What the ask's state says, in its card's last row: the presses while it waits (the pressed one
 * spinning while it works, the others held), else one line in the source's words with its presses
 * beside it. A line that replaces the presses fades in; one drawn as the card first paints is
 * placed.
 */
export function AskFooter(props: AskFooterProps) {
  const watching = use(ConversationWatchContext) && props.readerPresses !== true;
  const state: AskState = !watching
    ? props.state
    : props.state.kind === "waiting"
      ? { kind: "othersToAnswer", words: "Waiting for a project operator" }
      : props.state.kind === "working"
        ? { ...props.state, pressed: null }
        : props.state;
  const action = watching ? undefined : props.action;
  const pressing = state.kind === "waiting" || (state.kind === "working" && state.pressed !== null);
  const face = pressing ? "presses" : state.kind;
  const [first] = useState(face);
  const [moved, setMoved] = useState(false);
  if (!moved && face !== first) setMoved(true);

  if (pressing)
    return (
      // The presses stand in the card's row itself.
      <div className="contents" data-ask-footer={state.kind}>
        <ConversationPresses {...props} />
      </div>
    );
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2",
        moved && "motion-safe:animate-zerops-appear",
      )}
      data-ask-footer={state.kind}
      key={face}
    >
      <div className="grid min-w-0 gap-0.5 empty:hidden">
        <Line state={state} />
        {state.kind === "done" && state.told !== null ? (
          <Text render={<p />} variant="note" data-ask-told>
            {state.told}
          </Text>
        ) : null}
      </div>
      {action === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      )}
    </div>
  );
}

/**
 * The conversation's presses, in the change card's row: the main one, then any the kind adds —
 * the pressed one spinning while it works, the others held. Not now is under the head's ···; while
 * it works it spins here.
 */
function ConversationPresses(props: AskFooterProps) {
  const { state, main } = props;
  const working = state.kind === "working" ? state : null;
  return (
    <>
      {main === null || main === undefined ? null : (
        <Button
          className="@max-md:flex-1"
          disabled={working !== null || main.disabled === true}
          onClick={main.onPress}
          size="md"
          data-ask-main=""
          variant={main.brand?.look ?? (props.destructive === true ? "destructive" : "primary")}
        >
          {working?.pressed === "main" ? (
            <>
              <Spinner size="xs" />
              {working.words}
            </>
          ) : (
            <SpinnerOver waitsFor={main.waitsFor}>
              {main.brand?.mark}
              {main.label}
            </SpinnerOver>
          )}
        </Button>
      )}
      {working === null ? props.also : null}
      {working?.pressed === "notNow" ? (
        <Button disabled size="md" variant="ghost" data-ask-not-now="">
          <Spinner size="xs" />
          {NOT_NOW}
        </Button>
      ) : null}
    </>
  );
}

/** How long a press has worked: its text node counts each second, the card never re-renders. */
function CountingUp({ since }: { readonly since: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const update = () => {
      if (ref.current) ref.current.textContent = countedFrom(since);
    };
    update();
    // The one second clock: every counting duration writes in the same pass.
    return subscribeSecond(update);
  }, [since]);
  return (
    <span className="text-muted-foreground tabular-nums" ref={ref}>
      {countedFrom(since)}
    </span>
  );
}

function countedFrom(since: string): string {
  return formatWorkDuration(Date.now() - Date.parse(since));
}

/** The one grey line of a settled or someone else's ask; a failed one's in the error ink. */
function Line({ state }: { readonly state: AskState }) {
  switch (state.kind) {
    case "failed":
      return (
        <Text render={<p />} role="alert" variant="error">
          {state.words}
        </Text>
      );
    case "working":
      return (
        <Text className="flex min-w-0 items-center gap-2" render={<p />} variant="remark">
          <Spinner size="xs" />
          {state.words}
          {state.since === undefined ? null : <CountingUp since={state.since} />}
        </Text>
      );
    case "done":
    case "notNow":
    case "replaced":
    case "othersToAnswer":
    case "already":
      return state.words === null ? null : (
        <Text render={<p />} variant="remark">
          {state.words}
        </Text>
      );
    default:
      return null;
  }
}

/** A change shown as facts: each label beside its value, a changed value as was → now. */
export function AskFacts({
  rows,
}: {
  readonly rows: ReadonlyArray<{
    readonly label: string;
    readonly value: string;
    readonly was?: string;
  }>;
}) {
  return (
    <Card size="sm" variant="inset">
      <Facts mono>
        {rows.map((row) => (
          <Fact key={row.label} label={row.label} was={row.was}>
            {row.value}
          </Fact>
        ))}
      </Facts>
    </Card>
  );
}

export interface AskStep {
  /** The step's name in its list: "add", "sign-in". */
  readonly id: string;
  readonly label: ReactNode;
  /** A quiet word beside it: an address, whose access it uses. */
  readonly detail?: ReactNode;
  readonly state: "done" | "now" | "next";
  /** What it came to, at its end: "Added", "Signed in as Dana". */
  readonly end?: string | undefined;
  /** A press of its own at its end, for a step the person may take in any order. */
  readonly action?: ReactNode;
}

/** An ask's step as its number draws it: the one the person is on now is `current`. */
const ASK_STEP_STATE = { done: "done", now: "current", next: "todo" } as const satisfies Record<
  AskStep["state"],
  StepNumberState
>;

/** A composite ask's numbered steps, in the order that is real: add, then sign in. */
export function AskSteps({ steps }: { readonly steps: ReadonlyArray<AskStep> }) {
  return (
    <Card variant="inset">
      <List render={<ol />}>
        {steps.map((step, index) => (
          <li
            className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 px-3 py-2.5 text-body"
            data-ask-step={step.state}
            // A picture ask draws these inside an answer's words (`chat-markdown-island`): the mark
            // is what the stylesheet's "item after an item" rules key on there (index.css).
            data-md-li=""
            key={step.id}
          >
            <StepNumber n={index + 1} state={ASK_STEP_STATE[step.state]} />
            <span className="min-w-0">
              {step.label}
              {step.detail === undefined ? null : (
                <Text className="ms-1.5" variant="note">
                  {step.detail}
                </Text>
              )}
            </span>
            {step.end !== undefined ? (
              <Text variant="note">{step.end}</Text>
            ) : (
              (step.action ?? <span />)
            )}
          </li>
        ))}
      </List>
    </Card>
  );
}
