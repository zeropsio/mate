/**
 * Messages between a person's Mates, as a conversation draws them (the owner, 2026-11-17: "in the
 * color of the bot or something, to make it distinct", "classic show more"):
 *
 * - Another Mate's message, or its answer, is a speaker as any: its face in its hue in the lead
 *   column, "Fen → Opal" on its name line, its words on the name's edge, folded past a message's
 *   length behind Show more.
 * - This Mate's own answer to another Mate's message says "Opal → Fen" on its name line: the words
 *   went to Fen, not to the person (the owner, 2026-11-27: "without any wrapper that makes it
 *   obvious this is the reply sent to Fia, not something for the user"). The name line is that
 *   wrapper; a card around the words only moved them off the name's edge (the owner, 2026-11-28:
 *   "why even use the card at all").
 * - While this Mate waits for an answer, the asked Mate stands at the conversation's bottom, as work
 *   that runs on elsewhere does: its face live, what was asked and since when, its conversation a
 *   press away. A bare line there said nothing of whether anyone was at it.
 */
import {
  RUN_BAND,
  RUN_NOW_HEAD,
  RUN_NOW_LINE,
  RUN_NOW_VERB,
  RUN_NOW_WORDS,
  RUN_TRAY_WHOLE,
} from "~/components/chat/runTray";
import { cn } from "~/lib/utils";
import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import {
  type MateMessageFrom,
  type MateMessageItem,
  mateMessageNoticeHeading,
  mateMessageSenderName,
  type ScopedThreadRef,
  type ServerProviderSkill,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { CheckIcon, ChevronDownIcon, SendIcon, XIcon } from "lucide-react";
import { createContext, type ReactNode, use, useCallback, useMemo, useState } from "react";

import { mateActivityAtom } from "../../zerops/mateActivityAtoms";
import { useMateLook } from "../../zerops/useMateLook";
import { useOpenMate } from "../../zerops/useOpenMate";
import ChatMarkdown from "../ChatMarkdown";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import type { AwaitedMateAnswer, MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { TimelineRowCtx } from "../chat/timelineContext";
import { DetailRow, spanOf } from "../chat/DetailRow";
import { EventBadge } from "../chat/ConversationRows";
import { FOLD_FADE_MASK, foldsLikeAMessage } from "../chat/messageFold";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { MessageBubble } from "../ui/message-bubble";
import { MateFace } from "./primitives";
import { noticePersonSentence } from "./MateMessageRow.logic";

/**
 * Opens another Mate's conversation by its project: the conversation pane gives it (`OpenMateProvider`
 * around its `KeptTimelines`, under the router); where none is given, as in a design harness, a row opens nothing.
 */
export const OpenMateContext = createContext<((projectId: string) => void) | null>(null);

/** Gives the conversation pane's rows a way to open another Mate, as every door opens one. */
export function OpenMateProvider({ children }: { readonly children: ReactNode }) {
  const openMate = useOpenMate();
  const open = useCallback((projectId: string) => openMate({ projectId }), [openMate]);
  return <OpenMateContext value={open}>{children}</OpenMateContext>;
}

/**
 * What follows the sender's name: for a message its project, and HQ's mark that the person approved
 * sending it (the sender stays the Mate that wrote it); that it answered for an answer.
 */
function headingRest(
  item: Exclude<MateMessageItem, { kind: "notice" }>,
  name: string,
): string | null {
  if (item.kind === "answer") return "answered";
  const project = item.from.projectName.trim();
  const parts = [
    ...(project === "" || project === name ? [] : [project]),
    ...(item.approval === undefined ? [] : ["approved by you to send"]),
  ];
  return parts.length === 0 ? null : parts.join(" · ");
}

type MessageRowProps = {
  /**
   * It stands right under the words of the Mate that asked it, which say what matters from it:
   * an answer folds to "Opal answered". Anywhere else it is read whole.
   */
  readonly foldsUnder?: boolean;
  readonly item: MateMessageItem;
  readonly text: string;
  readonly mateName: string;
  readonly markdownCwd: string | undefined;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
};

export function MateMessageRow(props: MessageRowProps) {
  return props.item.kind === "notice" ? (
    <NoticeMessageRow {...props} item={props.item} />
  ) : (
    <PeerMessageRow {...props} item={props.item} />
  );
}

function NoticeMessageRow({
  item,
  text,
  mateName,
  markdownCwd,
  threadRef,
  skills,
}: MessageRowProps & {
  readonly item: Extract<MateMessageItem, { kind: "notice" }>;
}) {
  const { appId, repo, number } = item.about;
  const titleAtom = useMemo(
    () =>
      Atom.make(
        (get) =>
          get(shownHqAppChangesAtom)[appId]?.find(
            (change) => change.repo === repo && change.number === number,
          )?.title,
      ),
    [appId, repo, number],
  );
  const title = useAtomValue(titleAtom);
  const [open, setOpen] = useState(false);
  if (item.settled !== undefined)
    return (
      <SpeakerTurn
        face={
          <EventBadge tone="neutral">
            <CheckIcon />
          </EventBadge>
        }
        name={mateMessageNoticeHeading(item.about, title, item.settled)}
        surface="mate-message"
      />
    );
  const conflict = "conflict" in item.about ? item.about.conflict : undefined;
  const files = conflict?.paths.join(", ") ?? "";
  const meta =
    conflict === undefined
      ? noticePersonSentence(mateName)
      : `${files === "" || open ? "" : `${files} · `}${mateName} was asked to merge main into it.`;
  // HQ's notice opens the Mate's next turn as a person's message would: a speaker row, its mark a
  // badge in the failed tone on the faces' axis, what happened on its name line and what the Mate
  // does about it after, the words HQ told the Mate folded under that line.
  return (
    <SpeakerTurn
      face={
        <EventBadge tone="failed">
          <XIcon />
        </EventBadge>
      }
      meta={meta}
      name={mateMessageNoticeHeading(item.about, title)}
      surface="mate-message"
      toggle={{ open, onToggle: () => setOpen((shown) => !shown) }}
    >
      {files === "" ? null : (
        <Text className="mb-1.5 wrap-anywhere" render={<p />} variant="code">
          {files}
        </Text>
      )}
      <ChatMarkdown
        cwd={markdownCwd}
        skills={skills}
        text={text}
        threadRef={threadRef}
        variant="answer"
      />
    </SpeakerTurn>
  );
}

function PeerMessageRow({
  foldsUnder = false,
  item,
  text,
  mateName,
  markdownCwd,
  threadRef,
  skills,
}: MessageRowProps & {
  readonly item: Exclude<MateMessageItem, { kind: "notice" }>;
}) {
  const look = useMateLook(item.from.projectId);
  const name = mateMessageSenderName(item.from);
  const rest = headingRest(item, name);
  // Another Mate's answer to what this Mate asked it folds into the asking turn when it stands
  // right under it: the Mate goes through it in its own words there, so it is never a second full
  // copy. Standing alone (it came while the Mate worked on), it is read whole, as any message.
  const answered = foldsUnder && item.kind === "answer" && item.inReplyTo !== undefined;
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Its words fold as a person's and the Mate's own do: one rule for every message.
  const folds = !answered && foldsLikeAMessage(text);
  const folded = folds && !expanded;
  return (
    <SpeakerTurn
      face={<MateFace size={20} state="idle" {...look} />}
      meta={answered ? "answered" : item.kind === "answer" ? null : rest}
      name={name}
      surface="mate-message"
      to={answered ? undefined : mateName}
      toggle={answered ? { open, onToggle: () => setOpen((shown) => !shown) } : undefined}
    >
      <div
        className={folded ? "relative min-w-0 max-h-44 overflow-hidden" : "min-w-0"}
        data-mate-message-folded={folded ? "true" : "false"}
        style={folded ? { WebkitMaskImage: FOLD_FADE_MASK, maskImage: FOLD_FADE_MASK } : undefined}
      >
        <ChatMarkdown
          cwd={markdownCwd}
          skills={skills}
          text={text}
          threadRef={threadRef}
          variant="answer"
        />
      </div>
      {folds ? (
        // A quiet line on the words' edge, as a task's Brief is.
        <Text className="flex min-w-0 pt-1" render={<div />} variant="remark">
          <InlineButton
            aria-expanded={expanded}
            onClick={() => setExpanded((shown) => !shown)}
            tone="muted"
          >
            {expanded ? "Show less" : "Show more"}
            <ChevronDownIcon
              aria-hidden="true"
              className={expanded ? "ms-0.5 rotate-180" : "ms-0.5"}
            />
          </InlineButton>
        </Text>
      ) : null}
    </SpeakerTurn>
  );
}

/**
 * The Mate's words that went back as its answer to another Mate's message: framed in that Mate's
 * edge, under its face and "To" its name, so the person reads them as said to it.
 */
export function MateAnswerFrame({
  to,
  children,
}: {
  readonly to: MateMessageFrom;
  readonly children: ReactNode;
}) {
  const look = useMateLook(to.projectId);
  return (
    <MessageBubble
      data-zerops-surface="mate-answer"
      render={<article />}
      speaker="to-another-mate"
      tint={look.tint}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <header className="flex min-w-0 items-center gap-2 text-line">
          <MateFace size={24} state="idle" {...look} />
          <span className="min-w-0 truncate">
            <span className="text-muted-foreground">To </span>
            <span className="font-semibold text-mate-ink">{mateMessageSenderName(to)}</span>
          </span>
        </header>
        <div className="min-w-0">{children}</div>
      </div>
    </MessageBubble>
  );
}

/** The first line of what was asked; "Your message" where its words were not read. */
const askedTitle = (awaited: AwaitedMateAnswer): string =>
  awaited.words
    ?.split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "") ?? "Your message";

/**
 * One answer awaited: what was asked, the asked Mate's state now, since when; it opens that Mate.
 * Its mark is busy whatever the Mate is doing: the question is open until its answer comes. Where
 * the head names one Mate the row says only its state; under several, whose state it is.
 */
function AwaitedAnswerRow({
  awaited,
  named,
}: {
  readonly awaited: AwaitedMateAnswer;
  readonly named: boolean;
}) {
  const activity = useAtomValue(mateActivityAtom(awaited.projectId));
  const openMate = use(OpenMateContext);
  // Its state as its menu row says it; "Idle" where the row's words have none for nothing going on.
  const state = activity === undefined ? undefined : (activity.status?.label ?? "Idle");
  const word = named ? (state === undefined ? awaited.name : `${awaited.name} · ${state}`) : state;
  return (
    <DetailRow
      onOpen={openMate === null ? undefined : () => openMate(awaited.projectId)}
      time={spanOf(awaited.askedAt, null)}
      title={askedTitle(awaited)}
      tone="busy"
      word={word}
    />
  );
}

/** "Fia's answer", "answers from Fia and Sage". */
function awaitedWords(awaited: ReadonlyArray<AwaitedMateAnswer>): string {
  const names = [...new Set(awaited.map((entry) => entry.name))];
  if (names.length <= 1) return `Waiting for ${names[0] ?? "another Mate"}'s answer`;
  return `Waiting for answers from ${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
}

/**
 * The conversation's bottom while it waits for other Mates' answers: the first asked Mate's face
 * in its live state (working on it, idle, asleep), and a row per message asked.
 */
export function MateAnswerWait({
  awaited,
}: {
  readonly awaited: ReadonlyArray<AwaitedMateAnswer>;
}) {
  const first = awaited[0]!;
  const look = useMateLook(first.projectId);
  const activity = useAtomValue(mateActivityAtom(first.projectId));
  const several = new Set(awaited.map((entry) => entry.projectId)).size > 1;
  return (
    <section
      aria-label={awaitedWords(awaited)}
      className={cn(
        RUN_TRAY_WHOLE,
        "@container/panel animate-panel-in text-card-foreground motion-reduce:animate-none",
      )}
      data-zerops-surface="mate-answer-wait"
    >
      <div className={RUN_NOW_LINE}>
        <MateFace
          className="justify-self-center"
          size={24}
          state={activity?.face ?? "idle"}
          {...look}
        />
        <span className={cn(RUN_NOW_WORDS, RUN_NOW_HEAD)}>
          <span className={RUN_NOW_VERB}>{awaitedWords(awaited)}</span>
        </span>
      </div>
      <ul className={cn(RUN_BAND, "grid")}>
        {awaited.map((entry) => (
          <AwaitedAnswerRow awaited={entry} key={entry.id} named={several} />
        ))}
      </ul>
    </section>
  );
}

/**
 * A request a panel sent into this conversation (`fromPanel`): another Mate's proposal the person
 * approved, drawn as that request under whom it stands for, never as the person's own words.
 */
export function PanelMessageRow({
  row,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "panel-message" }>;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <SpeakerTurn
      face={<SendIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
      meta="approved by you"
      name={row.name === null ? "A request" : `${row.name}'s request`}
      surface="panel-message"
      to={ctx.speaker.name}
    >
      <ChatMarkdown
        cwd={ctx.markdownCwd}
        skills={ctx.skills}
        text={row.text}
        threadRef={ctx.threadRef ?? undefined}
        variant="answer"
      />
    </SpeakerTurn>
  );
}
