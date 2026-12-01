/**
 * One box for everything a Mate asks of a person, in two densities: `full` in the conversation
 * where it was asked, `compact` above the composer while the Mate is stopped on it. In the
 * conversation it is the conversation's one box ("a box means something is yours to open or
 * decide"): the title, the Mate's why on one grey line, and its one main press with ··· for the
 * rest (`AskFooter`); under them only what the press needs (a value's field, a picker opened by
 * its press: `AskSecretField`, `AskSteps`), and behind Details what explains it (`AskFacts`). It is
 * a box only while it waits on the reader (`askStanding`); answered, put off or replaced, it is a
 * grey line where it stood, saying what became of it. Production is the only red: its chip and its
 * main press. Props only: each kind's container reads its source.
 */
import {
  CalendarClockIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  EllipsisIcon,
  EyeIcon,
  FolderGit2Icon,
  GitBranchIcon,
  ImageIcon,
  KeyRoundIcon,
  type LucideIcon,
  PlugIcon,
  SparklesIcon,
  SquareKanbanIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";
import { Children, type ComponentType, type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "../chat/conversationWatch";

import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Fact, Facts } from "../ui/facts";
import { Spinner } from "../ui/spinner";
import { StepNumber, type StepNumberState } from "../ui/step-number";
import { useReportAskOnScreen } from "./askReveal";
import {
  type AskState,
  type AskStateKind,
  type AskWhere,
  NOT_NOW,
  askStanding,
  askWhereWords,
  isProduction,
} from "./ask.logic";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";
import { cn } from "~/lib/utils";

import { LineMark } from "../chat/LineMark";
import { TEXT_EDGE } from "../chat/runTray";
import { GitHubIcon } from "../Icons";

export type AskDensity = "full" | "compact";

interface AskCardProps {
  /** The ask's identity: what "Show in conversation" lands on. */
  readonly askId: string;
  /** Which kind of ask it is ("vault"), for what reads the card and the composer's top. */
  readonly kind: string;
  readonly density: AskDensity;
  /** Where it acts; `null` for an ask that acts nowhere (a message, a question). */
  readonly where: AskWhere | null;
  /** A verb and its subject: what the main press does. */
  readonly title: string;
  /** The Mate's own words for why it asks. */
  readonly why?: { readonly who: string; readonly words: string } | null | undefined;
  /** In the conversation: one line right under the title, saying where its work goes. */
  readonly line?: string | undefined;
  readonly state: AskStateKind;
  /** Compact: the asking Mate's face, waiting on the person. */
  readonly face?: ReactNode;
  /** Compact: goes to the card in the conversation. */
  readonly onShowInConversation?: (() => void) | undefined;
  /**
   * One quiet line under the title ("Goes to the vault, not the chat"): compact, in place of the
   * why; in the conversation, under what the press needs while it waits.
   */
  readonly note?: ReactNode;
  /** In the conversation: its kind's words where the kind's own do not fit ("Crew run"). */
  readonly label?: string | undefined;
  /**
   * In the conversation, once told: what it asked about, before what became of it ("Test account
   * e-mail · In Flo's vault"), for a kind whose words do not name it.
   */
  readonly subject?: string | undefined;
  /** In the conversation: what explains it, folded behind Details while it waits. */
  readonly details?: ReactNode | undefined;
  /**
   * What the press needs, under the card while it wants someone; once told, what it became, where a
   * kind follows it on (the task a Board put made), under its line.
   */
  readonly children?: ReactNode;
  readonly footer: ReactNode;
}

/** Each kind's mark, and its words for a screen reader before the box's title. */
const ASK_KINDS: Readonly<
  Record<string, { readonly words: string; readonly icon: LucideIcon | ComponentType }>
> = {
  vault: { words: "Vault value", icon: KeyRoundIcon },
  mirror: { words: "GitHub", icon: GitHubIcon },
  origin: { words: "Where the code lives", icon: FolderGit2Icon },
  board: { words: "For the Board", icon: SquareKanbanIcon },
  start: { words: "Starting point", icon: GitBranchIcon },
  proposal: { words: "Proposal", icon: SparklesIcon },
  proposal_effect: { words: "Proposal", icon: SparklesIcon },
  reveal: { words: "Reveal", icon: EyeIcon },
  mcp: { words: "Tool", icon: PlugIcon },
  "mcp-add": { words: "Tool", icon: PlugIcon },
  picture: { words: "Picture", icon: ImageIcon },
  schedule: { words: "Schedule", icon: CalendarClockIcon },
  crew: { words: "Crew", icon: UsersIcon },
  persona: { words: "Persona", icon: UserRoundIcon },
  question: { words: "Question", icon: CircleHelpIcon },
};
const ANY_KIND = { words: "Ask", icon: CircleHelpIcon };

function WhereChip({ where }: { readonly where: AskWhere | null }) {
  if (where === null) return null;
  return <Badge tone={isProduction(where) ? "danger" : "neutral"}>{askWhereWords(where)}</Badge>;
}

export function AskCard(props: AskCardProps) {
  return props.density === "compact" ? (
    <AskCardDock {...props} />
  ) : (
    <ConversationAskCard {...props} />
  );
}

/** What reads the card (the dock's "Show in conversation", the composer's top) finds it by these. */
function askMarks(props: AskCardProps) {
  return {
    "aria-label": props.title,
    role: "group",
    "data-ask-id": props.askId,
    "data-ask-kind": props.kind,
    "data-ask-density": props.density,
    "data-ask-state": props.state,
  } as const;
}

/** Nothing to draw is no body, and no gap for one. */
function bodyOf(children: ReactNode): ReactNode | undefined {
  return Children.toArray(children).length === 0 ? undefined : children;
}

function AskCardDock(props: AskCardProps) {
  const { title } = props;
  return (
    <AskDock
      actions={
        <>
          {props.footer}
          {props.onShowInConversation === undefined ? null : (
            <Button onClick={props.onShowInConversation} size="sm" variant="ghost">
              Show in conversation
            </Button>
          )}
        </>
      }
      askId={props.askId}
      detail={props.note}
      face={props.face}
      kind={props.kind}
      label={title}
      state={props.state}
      title={title}
      where={props.where}
    >
      {bodyOf(props.children)}
    </AskDock>
  );
}

/**
 * The card in the conversation: its kind and where it acts, the title, the why on one quiet line,
 * the main press and ··· beside them; under them what the press needs while it wants someone, and
 * Details folded. Told (answered, put off, replaced), the card is a line where it stood. It says
 * whether it is in view, so the dock shows only while it is not.
 */
function ConversationAskCard(props: AskCardProps) {
  const cardRef = useReportAskOnScreen(props.askId);
  const { title, why, where } = props;
  const body = bodyOf(props.children);
  const marks = askMarks(props);
  const kind = ASK_KINDS[props.kind] ?? ANY_KIND;
  const Icon = kind.icon;
  const standing = askStanding(props.state);
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (standing === "told") {
    // Put off, the line names what was put off, for a kind that names no subject of its own.
    const subject = props.subject ?? (props.state === "notNow" ? title : undefined);
    // One line: its kind's mark, what was asked about, what became of it and who said so. In a
    // narrow column (a phone) what was asked about stands whole on the first line and what became
    // of it under it, never cut to a word beside it.
    const line = (
      <Text
        {...(body === undefined ? marks : {})}
        className={cn(TEXT_EDGE, "@container flex min-w-0 items-start")}
        ref={body === undefined ? cardRef : undefined}
        render={<div />}
        variant="remark"
      >
        <span className="me-2 flex h-7 shrink-0 items-center @max-md:h-6">
          <LineMark>
            <Icon />
          </LineMark>
        </span>
        <div className="flex min-w-0 flex-1 items-center @max-md:flex-col @max-md:items-stretch">
          {subject === undefined ? null : (
            <span className="flex h-7 min-w-0 shrink items-center @max-md:h-6">
              <span className="min-w-0 truncate font-medium text-foreground">{subject}</span>
              <span aria-hidden="true" className="px-1.5 @max-md:hidden">
                ·
              </span>
            </span>
          )}
          <div className="min-w-0 flex-1">{props.footer}</div>
        </div>
      </Text>
    );
    // What it became, where a kind follows it on (the task a Board put made): under its line.
    return body === undefined ? (
      line
    ) : (
      <div {...marks} className="grid min-w-0 gap-1.5" ref={cardRef}>
        {line}
        <div className={cn(TEXT_EDGE, "grid min-w-0 gap-2 empty:hidden")}>{body}</div>
      </div>
    );
  }

  const asking = standing === "asking";
  const production = where !== null && isProduction(where);
  return (
    <Card {...marks} ref={cardRef} variant="flat">
      {/* The box's words stand on the conversation's text edge, 16 px inside its 1 px edge: its
          title, its reason, and under them everything its press needs. */}
      <div className="@container grid min-w-0 px-3 py-3.5 sm:px-4">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 @max-md:grid-cols-1">
          <div className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)] gap-x-2 gap-y-0.5">
            {/* Its kind's mark, on the box's text edge beside its title: a key, a board, a plug. */}
            <span
              aria-hidden="true"
              className="flex h-6 items-center justify-center text-muted-foreground [&_svg]:size-4"
            >
              <Icon />
            </span>
            <Text className="line-clamp-2" render={<p />} variant="headline">
              <span className="sr-only">
                {props.label ?? kind.words}
                {where === null ? "" : `, ${askWhereWords(where)}`}:{" "}
              </span>
              {title}
            </Text>
            {props.line === undefined ? null : (
              <Text className="col-start-2 line-clamp-2" render={<p />} variant="remark">
                {props.line}
              </Text>
            )}
            {(why === null || why === undefined) && !production ? null : (
              <Text
                className="col-start-2 line-clamp-2"
                render={<p />}
                variant="remark"
                data-ask-why
              >
                {production ? (
                  <Badge className="me-1.5 align-middle" tone="danger">
                    {askWhereWords(where)}
                  </Badge>
                ) : null}
                {why?.words}
              </Text>
            )}
          </div>
          {/* An ask answered by what stands under it (a line of choices) has no press here. */}
          {asking && props.footer !== null ? (
            <div className="flex min-w-0 justify-end">{props.footer}</div>
          ) : null}
        </div>
        {/* What the press needs stands under the title, on the title's edge: the kind's mark
            hangs alone in its column, so the box reads down one line. */}
        <div className="grid min-w-0 gap-2.5 ps-7 pt-3 empty:hidden">
          {asking ? null : props.footer}
          {body === undefined ? null : (
            <div className="grid min-w-0 gap-2 empty:hidden">{body}</div>
          )}
          {asking && props.note !== undefined ? (
            <Text render={<p />} variant="note">
              {props.note}
            </Text>
          ) : null}
          {asking && props.details !== undefined ? (
            <Text
              className="grid min-w-0 justify-items-start gap-2"
              render={<div />}
              variant="remark"
            >
              <InlineButton
                aria-expanded={detailsOpen}
                onClick={() => setDetailsOpen((open) => !open)}
                tone="muted"
              >
                Details
                <ChevronDownIcon
                  aria-hidden="true"
                  className={detailsOpen ? "ms-0.5 rotate-180" : "ms-0.5"}
                />
              </InlineButton>
              {detailsOpen ? (
                <div className="grid w-full min-w-0 gap-2 text-body text-foreground">
                  {props.details}
                </div>
              ) : null}
            </Text>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/**
 * The compact density: an ask above the composer, where the Mate waits on the person, in the one
 * look every ask there has (the owner's pick, "Composer Strips" S6): the asking Mate's face, where
 * it acts and what it asks in one line, a quiet line under it, the presses at the end — under
 * everything once the composer is too narrow for both — and what it asks with under the line.
 */
export function AskDock(props: {
  /** What a screen reader calls it. */
  readonly label: string;
  /** Which ask it is, for what reads the composer's top (`data-composer-top`). */
  readonly kind: string;
  readonly face: ReactNode;
  readonly where?: AskWhere | null | undefined;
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
    >
      {/* What is asked comes before its presses, for a reader and for the Tab key; the grid sets
          the presses beside the line, and under everything once the composer is too narrow. */}
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 pt-3 pe-2 pb-3 ps-4 @max-xl:grid-cols-[28px_minmax(0,1fr)]">
        <div className="col-start-1 row-start-1 grid place-items-center">{props.face}</div>
        <div className="col-start-2 row-start-1 min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <WhereChip where={props.where ?? null} />
            <p className="min-w-0 truncate font-medium text-foreground text-line leading-4.5">
              {props.title}
            </p>
          </div>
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
          <div className="col-start-3 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-1 @max-xl:col-start-2 @max-xl:-col-end-1 @max-xl:row-start-auto">
            {props.actions}
          </div>
        )}
      </div>
    </section>
  );
}

export interface AskFooterProps {
  readonly state: AskState;
  readonly density: AskDensity;
  /** The main press, named for its result: "Save to vault", "Set on production". */
  readonly main?:
    | { readonly label: string; readonly onPress: () => void; readonly disabled?: boolean }
    | null
    | undefined;
  /** Its target is Production, or it stops or deletes: the main press carries the risk colour. */
  readonly destructive?: boolean;
  readonly onNotNow?: (() => void) | undefined;
  /** More presses between the main one and Not now: "Only Juno". */
  readonly also?: ReactNode;
  /** The one press beside a line: Try again, Ask Petr, Open it again, Hide. */
  readonly action?: ReactNode;
}

/**
 * What the ask's state says, in its one place: the presses while it waits (the pressed one
 * spinning while it works, the others held), else one line in the source's words with at most
 * one press beside it. A line that replaces the presses fades in; one drawn as the card first
 * paints is placed.
 */
export function AskFooter(props: AskFooterProps) {
  const watching = use(ConversationWatchContext);
  const { density } = props;
  const state: AskState = !watching
    ? props.state
    : props.state.kind === "waiting"
      ? { kind: "othersToAnswer", words: "Waiting for a project operator" }
      : props.state.kind === "working"
        ? { ...props.state, pressed: null }
        : props.state;
  const action = watching ? undefined : props.action;
  const size = density === "compact" ? "sm" : "md";
  const pressing = state.kind === "waiting" || (state.kind === "working" && state.pressed !== null);
  const face = pressing ? "presses" : state.kind;
  const [first] = useState(face);
  const [moved, setMoved] = useState(false);
  if (!moved && face !== first) setMoved(true);
  const told = askStanding(state.kind) === "told";

  const body = pressing ? (
    density === "compact" ? (
      <Presses {...props} size={size} />
    ) : (
      <ConversationPresses {...props} />
    )
  ) : density === "full" && told ? (
    // The line that stands where the card stood: what became of it, and its one way on.
    <div className="flex min-w-0 items-center gap-x-3">
      <span className="min-w-0 truncate">{state.words}</span>
      {action === undefined ? null : <span className="shrink-0">{action}</span>}
    </div>
  ) : (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <Line state={state} />
        {state.kind === "done" && state.told !== null ? (
          <Text render={<p />} variant="note" data-ask-told>
            {state.told}
          </Text>
        ) : null}
      </div>
      {action}
    </div>
  );
  return (
    <div
      className={
        density === "compact"
          ? "flex min-h-7 items-center text-body"
          : told
            ? // Under what it asked about, in a narrow column (`ConversationAskCard`): a line's height.
              "flex min-h-7 min-w-0 items-center @max-md:min-h-5"
            : "flex min-h-8 min-w-0 items-center text-body"
      }
      data-ask-footer={state.kind}
    >
      <div
        className={moved ? "min-w-0 flex-1 motion-safe:animate-zerops-appear" : "min-w-0 flex-1"}
        key={face}
      >
        {body}
      </div>
    </div>
  );
}

/**
 * The conversation's presses: the main one, any the kind adds, and ··· holding Not now — the
 * pressed one spinning while it works, the others held.
 */
function ConversationPresses(props: AskFooterProps) {
  const { state, main } = props;
  const working = state.kind === "working" ? state : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      {working === null ? props.also : null}
      {main === null || main === undefined ? null : (
        <Button
          disabled={working !== null || main.disabled === true}
          onClick={main.onPress}
          size="sm"
          data-ask-main=""
          variant={props.destructive === true ? "destructive" : "primary"}
        >
          {working?.pressed === "main" ? <Spinner size="xs" /> : null}
          {working?.pressed === "main" ? working.words : main.label}
        </Button>
      )}
      {working?.pressed === "notNow" ? (
        <Button disabled size="sm" variant="ghost" data-ask-not-now="">
          <Spinner size="xs" />
          {NOT_NOW}
        </Button>
      ) : props.onNotNow === undefined ? null : (
        <Menu>
          <MenuTrigger
            disabled={working !== null}
            render={<Button aria-label="More" size="icon-sm" variant="ghost" />}
          >
            <EllipsisIcon aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem data-ask-not-now="" onClick={props.onNotNow}>
              {NOT_NOW}
            </MenuItem>
          </MenuPopup>
        </Menu>
      )}
    </div>
  );
}

function Presses(props: AskFooterProps & { readonly size: "sm" | "md" }) {
  const { state, main, size } = props;
  const working = state.kind === "working" ? state : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {main === null || main === undefined ? null : (
        <Button
          disabled={working !== null || main.disabled === true}
          onClick={main.onPress}
          size={size}
          data-ask-main=""
          variant={props.destructive === true ? "destructive" : "primary"}
        >
          {working?.pressed === "main" ? <Spinner size="xs" /> : null}
          {working?.pressed === "main" ? working.words : main.label}
        </Button>
      )}
      {working === null ? props.also : null}
      {props.onNotNow === undefined ? null : (
        <Button
          data-ask-not-now=""
          disabled={working !== null}
          onClick={props.onNotNow}
          size={size}
          variant="ghost"
        >
          {working?.pressed === "notNow" ? <Spinner size="xs" /> : null}
          {NOT_NOW}
        </Button>
      )}
    </div>
  );
}

/** The one line of a settled, failed or someone else's ask, said once with its mark. */
function Line({ state }: { readonly state: AskState }) {
  switch (state.kind) {
    case "done":
      return (
        <Badge dot tone="success" wrap>
          {state.words}
        </Badge>
      );
    case "failed":
      return (
        <Badge dot role="alert" tone="danger" wrap>
          {state.words}
        </Badge>
      );
    case "notNow":
    case "replaced":
      return (
        <span className="text-muted-foreground">
          <Badge dot wrap>
            {state.words}
          </Badge>
        </span>
      );
    case "working":
      return (
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <Spinner size="xs" />
          {state.words}
        </span>
      );
    case "othersToAnswer":
      return <Text variant="note">{state.words}</Text>;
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
            {step.end === undefined ? <span /> : <Text variant="note">{step.end}</Text>}
          </li>
        ))}
      </List>
    </Card>
  );
}
