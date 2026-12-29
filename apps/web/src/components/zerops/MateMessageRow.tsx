/**
 * Messages between a person's Mates, as a conversation draws them (the owner, 2026-11-17: "in the
 * color of the bot or something, to make it distinct", "classic show more"):
 *
 * - Another Mate's message, or its answer, is a speaker as any: its face in its hue in the lead
 *   column, "Fen asked Opal" on its name line, its words on the name's edge with a rule in its hue
 *   running down from its face (the owner, 2026-11-30: a name line alone left them
 *   "unrecognizable from normal messages"), folded past a message's length behind Show more.
 * - This Mate's own answer to another Mate's message says "Opal → Fen" on its name line: the words
 *   went to Fen, not to the person (the owner, 2026-11-27: "without any wrapper that makes it
 *   obvious this is the reply sent to Fia, not something for the user"). The name line is that
 *   wrapper; a card around the words only moved them off the name's edge (the owner, 2026-11-28:
 *   "why even use the card at all").
 * - A connected assistant's ask (ChatGPT, Claude…) is drawn as a Mate's is, its mark the assistant's
 *   and "for you" where a Mate's row says its project: its person asked through it. This Mate's
 *   answer to it stays its own turn: the assistant reads it, not the person here, and no Mate does.
 * - While this Mate waits for an answer, the asked Mate stands at the conversation's bottom, as work
 *   that runs on elsewhere does: its face live, what was asked and since when, its conversation a
 *   press away. A bare line there said nothing of whether anyone was at it.
 */
import { InlineFold } from "~/components/ui/opens";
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
import { CHIEF_NAME } from "@t3tools/client-runtime/zerops/chief";
import { mateAnswerWaitLine } from "@t3tools/client-runtime/zerops/model";
import {
  type MateMessageFrom,
  type MateMessageItem,
  type MateNoticeCheck,
  mateMessageSenderName,
  type ScopedThreadRef,
  type ServerProviderSkill,
} from "@t3tools/contracts";
import {
  ArrowUpRightIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleSlashIcon,
  CircleXIcon,
  FileIcon,
  SendIcon,
} from "lucide-react";
import { createContext, type ReactNode, use, useCallback, useState } from "react";

import { mateActivityAtom } from "../../zerops/mateActivityAtoms";
import { useHqAppDetail } from "../../zerops/useHqAppDetail";
import { useLinkedChange } from "../../zerops/useLinkedChange";
import { useMateLook } from "../../zerops/useMateLook";
import { useOpenMate } from "../../zerops/useOpenMate";
import ChatMarkdown, {
  MarkdownPictureSizesContext,
  WordsOfAnotherMateContext,
} from "../ChatMarkdown";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import type { AwaitedMateAnswer, MessagesTimelineRow } from "../chat/timelineRows/row";
import { TimelineRowCtx } from "../chat/timelineContext";
import { DetailRow, spanOf } from "../chat/DetailRow";
import { LineMark, NoteMark } from "../chat/LineMark";
import { FoldedWords } from "../chat/FoldedWords";
import { foldsLikeAMessage } from "../chat/messageFold";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { useAskedMateWord } from "./mateFaceLine";
import { useRecordedPerson } from "../../zerops/useZeropsMateOwners";
import { MateFace } from "./primitives";
import { AssistantMark } from "../assistants/AssistantMark";
import {
  approvedByWords,
  assistantForWords,
  conflictNoticeFiles,
  mateNoticeLook,
  noticeCheckWord,
  noticePersonSentence,
} from "./MateMessageRow.logic";

/**
 * Opens another Mate's conversation by its project: the conversation pane gives it (`OpenMateProvider`
 * around its `KeptTimelines`, under the router); where none is given, as in a design harness, a row opens nothing.
 */
const OpenMateContext = createContext<((projectId: string) => void) | null>(null);

/** Gives the conversation pane's rows a way to open another Mate, as every door opens one. */
export function OpenMateProvider({ children }: { readonly children: ReactNode }) {
  const openMate = useOpenMate();
  const open = useCallback((projectId: string) => openMate({ projectId }), [openMate]);
  return <OpenMateContext value={open}>{children}</OpenMateContext>;
}

/** A message that is no notice: another Mate's, or a connected assistant's ask. */
type Sent = Exclude<MateMessageItem, { readonly kind: "notice" }>;
/** An ask a connected assistant passed on for its person. */
type AssistantAsk = Extract<Sent, { readonly assistant: unknown }>;
/** A message another Mate sent: an ask, an answer or a follow-up. */
type MateSent = Exclude<Sent, AssistantAsk>;

/**
 * What follows the sender's name: for a message its project, and HQ's mark that a person approved
 * sending it, named as `approver` (the sender stays the Mate that wrote it); that it answered for an
 * answer.
 */
function headingRest(item: MateSent, name: string, approver: "you" | string | null): string | null {
  if (item.kind === "answer") return "answered";
  if (item.kind === "follow-up") return "followed up";
  const project = item.from.projectName.trim();
  const parts = [
    ...(project === "" || project === name ? [] : [project]),
    ...(item.approval === undefined ? [] : [`${approvedByWords(approver)} to send`]),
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
  const { item } = props;
  if (item.kind === "notice") return <NoticeMessageRow {...props} item={item} />;
  const name = mateMessageSenderName(item);
  return "assistant" in item ? (
    <AssistantMessageRow {...props} item={item} name={name} />
  ) : (
    <PeerMessageRow {...props} item={item} name={name} />
  );
}

/** How many of a notice's lines stand before "N more". */
const NOTICE_LINES_SHOWN = 5;

function NoticeMessageRow({
  item,
  mateName,
}: MessageRowProps & {
  readonly item: Extract<MateMessageItem, { kind: "notice" }>;
}) {
  const change = useNoticeChange(item.about);
  const { heading, settled, hidden } = mateNoticeLook(item, change);
  if (hidden) return null;
  if (settled !== undefined)
    return (
      <SpeakerTurn
        face={
          <LineMark>
            <CheckIcon className="text-muted-foreground" />
          </LineMark>
        }
        name={heading}
        quiet
        surface="mate-message"
      />
    );

  // The notice opens the Mate's next turn: what failed, a line for each thing that failed with its
  // own mark, and that the Mate was told. HQ's words are the Mate's to read, never quoted here.
  if ("conflict" in item.about)
    return (
      <SpeakerTurn face={<NoteMark />} name={heading} quiet surface="mate-message">
        <NoticeLines
          lines={conflictNoticeFiles(item.about, change?.repos.length ?? 0).map(
            ({ repo, path }) => ({
              key: `${repo ?? ""}:${path}`,
              mark: <FileIcon className="text-muted-foreground" />,
              label: (
                <>
                  <span className="truncate font-mono text-line">{path}</span>
                  {repo === undefined ? null : (
                    <Text className="shrink-0" render={<span />} variant="voice">
                      in {repo}
                    </Text>
                  )}
                </>
              ),
            }),
          )}
          told={`${mateName} was asked to bring the merged code into it.`}
        />
      </SpeakerTurn>
    );
  if ("refused" in item.about)
    return (
      <SpeakerTurn face={<NoteMark />} name={heading} quiet surface="mate-message">
        <NoticeLines lines={[]} told={`${mateName} was asked to fix it.`} />
      </SpeakerTurn>
    );
  if ("service" in item.about)
    return (
      <SpeakerTurn face={<NoteMark />} name={heading} quiet surface="mate-message">
        <NoticeLines lines={[]} told={noticePersonSentence(mateName)} />
      </SpeakerTurn>
    );
  // A comment is said by its own line in the conversation (`mateNoticeLook`).
  if ("commentId" in item.about) return null;
  const checks = item.about.checks ?? [];
  // The pull request of the repository the notice is about.
  const noticed = item.about.repo;
  const pullRequest = change?.repos.find(({ repo }) => repo === noticed)?.pullRequest;
  const lines =
    checks.length > 0
      ? checks.map((check, index) => checkLine(check, index))
      : "failed" in item.about && item.about.failed.includes("github") && pullRequest !== undefined
        ? [
            {
              key: "pull-request",
              mark: <CircleXIcon className="text-status-failed-text" />,
              label: <GitHubLink label="Its checks on GitHub" url={pullRequest.url} />,
            },
          ]
        : [];
  return (
    <SpeakerTurn face={<NoteMark />} name={heading} quiet surface="mate-message">
      <NoticeLines lines={lines} told={noticePersonSentence(mateName)} />
    </SpeakerTurn>
  );
}

type NoticeLine = { readonly key: string; readonly mark: ReactNode; readonly label: ReactNode };

/** A failed check: its mark says how it ended, its name opens its page on GitHub. */
function checkLine(check: MateNoticeCheck, index: number): NoticeLine {
  const word = noticeCheckWord(check.conclusion);
  // GitHub names every check run; HQ's words say "a check" where it named none.
  const name = check.name || "A check";
  const mark =
    check.conclusion === "cancelled" ||
    check.conclusion === "skipped" ||
    check.conclusion === "stale" ? (
      <CircleSlashIcon className="text-muted-foreground" />
    ) : check.conclusion === "action_required" ? (
      <CircleAlertIcon className="text-status-attention" />
    ) : (
      <CircleXIcon className="text-status-failed-text" />
    );
  return {
    key: `${index}:${name}`,
    mark,
    label: (
      <>
        {check.url === "" ? (
          <span className="truncate text-foreground">{name}</span>
        ) : (
          <GitHubLink label={name} url={check.url} />
        )}
        {word === null ? null : (
          <Text className="shrink-0" render={<span />} variant="voice">
            {word}
          </Text>
        )}
      </>
    ),
  };
}

/** A name that opens its page on GitHub, the arrow saying it leaves. */
function GitHubLink({ label, url }: { readonly label: string; readonly url: string }) {
  return (
    <InlineButton
      className="min-w-0 shrink"
      render={<a href={url} rel="noreferrer" target="_blank" />}
      tone="plain"
    >
      <span className="truncate font-normal">{label}</span>
      <ArrowUpRightIcon aria-hidden="true" className="text-muted-foreground" />
    </InlineButton>
  );
}

/**
 * A notice's lines under its heading, each its mark in the faces' column and its words on the
 * heading's edge, the first five and then a press for the rest; last, beside the Mate's face, that
 * it was told.
 */
function NoticeLines({
  lines,
  told,
}: {
  readonly lines: ReadonlyArray<NoticeLine>;
  readonly told: string;
}) {
  const { speaker } = use(TimelineRowCtx);
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, NOTICE_LINES_SHOWN);
  const rest = lines.length - shown.length;
  return (
    <div className="-mt-0.5 grid min-w-0">
      {shown.length === 0 ? null : (
        <ul className="grid min-w-0">
          {shown.map((line, index) => (
            <li
              className={cn(
                "flex min-h-7 min-w-0 items-center gap-2 text-prose",
                index >= NOTICE_LINES_SHOWN && "animate-detail-in motion-reduce:animate-none",
              )}
              key={line.key}
            >
              <LineMark>{line.mark}</LineMark>
              <span className="flex min-w-0 items-center gap-1.5">{line.label}</span>
            </li>
          ))}
        </ul>
      )}
      {rest === 0 ? null : (
        <Text className="flex min-h-7 items-center ps-7" render={<div />} variant="voice">
          <InlineFold onClick={() => setAll(true)}>{rest} more</InlineFold>
        </Text>
      )}
      <Text className="mt-1.5 flex min-h-7 items-center gap-2" render={<p />} variant="voice">
        <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
          <MateFace shape={speaker.shape} size={16} state="idle" tint={speaker.tint} />
        </span>
        {told}
      </Text>
    </div>
  );
}

const NO_CHANGE = { appId: null, number: 0 } as const;

function useNoticeChange(about: Extract<MateMessageItem, { kind: "notice" }>["about"]) {
  // A notice about a service has no change to read.
  const { appId, number } = "service" in about ? NO_CHANGE : about;
  const listed = useAtomValue(shownHqAppChangesAtom, (apps) =>
    appId === null ? undefined : apps[appId]?.find((change) => change.number === number),
  );
  // A conflict follows its change's standing, a refusal its head: both read the change's record.
  const { changes } = useHqAppDetail("conflict" in about || "refused" in about ? appId : null);
  const current = changes?.find((change) => change.number === number);
  // The shared app stream has all visible open changes and bounded settled history.
  const older = useLinkedChange(
    changes !== undefined && current === undefined && appId !== null ? { appId, number } : null,
  );
  return current ?? (older.kind === "read" ? older.pull : listed);
}

function PeerMessageRow({
  foldsUnder = false,
  item,
  text,
  mateName,
  markdownCwd,
  threadRef,
  skills,
  name,
}: MessageRowProps & {
  readonly item: MateSent;
  /** The sending Mate's name (`mateMessageSenderName`). */
  readonly name: string;
}) {
  const look = useMateLook(item.from.projectId);
  const approver = useRecordedPerson(item.approval?.by ?? null);
  const rest = headingRest(item, name, approver);
  // Another Mate's answer to what this Mate asked it folds into the asking turn when it stands
  // right under it: the Mate goes through it in its own words there, so it is never a second full
  // copy. Standing alone (it came while the Mate worked on), it is read whole, as any message.
  const answered = foldsUnder && item.kind === "answer" && item.inReplyTo !== undefined;
  const [open, setOpen] = useState(false);
  const folds = !answered && foldsLikeAMessage(text);
  return (
    <SpeakerTurn
      face={<MateFace mark={name === CHIEF_NAME} size={20} state="idle" {...look} />}
      meta={answered ? "answered" : item.kind === "ask" ? rest : null}
      name={name}
      surface="mate-message"
      to={answered ? undefined : mateName}
      verb={peerVerb(item.kind)}
      other={{ tint: look.tint }}
      toggle={answered ? { open, onToggle: () => setOpen((shown) => !shown) } : undefined}
    >
      <FoldedWords folds={folds}>
        {/* Its words are that Mate's: a picture they name of its own is read here only where it came with them. */}
        <WordsOfAnotherMateContext value={name}>
          <MarkdownPictureSizesContext value={item.pictures}>
            <ChatMarkdown
              cwd={markdownCwd}
              skills={skills}
              text={text}
              threadRef={threadRef}
              variant="answer"
            />
          </MarkdownPictureSizesContext>
        </WordsOfAnotherMateContext>
      </FoldedWords>
    </SpeakerTurn>
  );
}

/**
 * A connected assistant's ask, as a Mate's is drawn: its mark and name, whom it asked and for whom,
 * its words on the name's edge under a quiet rule, folded past a message's length.
 */
function AssistantMessageRow({
  item,
  text,
  mateName,
  markdownCwd,
  threadRef,
  skills,
  name,
}: MessageRowProps & {
  readonly item: AssistantAsk;
  /** The assistant's name (`mateMessageSenderName`). */
  readonly name: string;
}) {
  const person = useRecordedPerson(item.fromOwner ?? null);
  return (
    <SpeakerTurn
      face={<AssistantMark name={name} size="xs" />}
      meta={assistantForWords(person)}
      name={name}
      other={{}}
      surface="mate-message"
      to={mateName}
      verb="asked"
    >
      <FoldedWords folds={foldsLikeAMessage(text)}>
        {/* Its words are the assistant's: a picture they name is none of this Mate's. */}
        <WordsOfAnotherMateContext value={name}>
          <ChatMarkdown
            cwd={markdownCwd}
            skills={skills}
            text={text}
            threadRef={threadRef}
            variant="answer"
          />
        </WordsOfAnotherMateContext>
      </FoldedWords>
    </SpeakerTurn>
  );
}

/** What another Mate did with its message: asked, answered, or followed up an answer. */
function peerVerb(kind: "ask" | "answer" | "follow-up"): "asked" | "answered" | "followed up" {
  return kind === "answer" ? "answered" : kind === "follow-up" ? "followed up" : "asked";
}

/**
 * The mark of a message that reached the Mate in its work: its sender's face, a connected
 * assistant's mark, a notice's mark.
 */
export function MateMessageRunMark({ item }: { readonly item: MateMessageItem }) {
  if (item.kind === "notice") return <NoteMark />;
  if ("assistant" in item) return <AssistantMark name={item.assistant.name} size="xs" />;
  return <PeerFace projectId={item.from.projectId} />;
}

/** Another Mate's own face, in a Chief's conversation too: the mark there is the Chief's. */
function PeerFace({ projectId }: { readonly projectId: string }) {
  return <MateFace mark={false} size={20} state="idle" {...useMateLook(projectId)} />;
}

/**
 * Another Mate's message, or HQ's notice, where it reached the Mate in its work: one line on the
 * log's edge beside its sender's mark, who said it and then how it starts; the message itself
 * stands whole on the page above the card. The person's own words keep their bubble on their
 * side: another voice in that bubble read as the person's.
 */
export function MateMessageRunLine({
  item,
  line,
}: {
  readonly item: MateMessageItem;
  /** How its words start. */
  readonly line: string;
}) {
  if (item.kind === "notice") return <NoticeRunLine item={item} />;
  return (
    <p className="min-w-0 truncate" data-chat-kind="mate-message">
      <span className="font-medium text-foreground">{mateMessageSenderName(item)}</span>
      <Text className="ms-1.5" render={<span />} variant="voice">
        {peerVerb(item.kind)}
      </Text>
      {line === "" ? null : <span className="ms-1.5 text-foreground">{line}</span>}
    </p>
  );
}

function NoticeRunLine({ item }: { readonly item: Extract<MateMessageItem, { kind: "notice" }> }) {
  const { heading } = mateNoticeLook(item, useNoticeChange(item.about));
  return (
    <p className="min-w-0 truncate font-medium text-foreground" data-chat-kind="mate-notice">
      {heading}
    </p>
  );
}

/**
 * The Mate's words that went back as its answer to another Mate's message, in its work: plain
 * words under a grey "To" its name, so the person reads them as said to it.
 */
export function MateAnswerFrame({
  to,
  children,
}: {
  readonly to: MateMessageFrom;
  readonly children: ReactNode;
}) {
  return (
    <article className="grid min-w-0 gap-1" data-zerops-surface="mate-answer">
      <Text render={<p />} variant="voice">
        To {mateMessageSenderName({ from: to })}
      </Text>
      <div className="min-w-0 text-foreground">{children}</div>
    </article>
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
  const state = useAskedMateWord(awaited.projectId);
  const openMate = use(OpenMateContext);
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
  // Its entrance plays once (`ConversationAfterWork`): the list re-seating its row never fades it
  // again.
  const [entered, setEntered] = useState(false);
  return (
    <section
      aria-label={mateAnswerWaitLine(awaited.map(({ name }) => name))}
      className={cn(
        RUN_TRAY_WHOLE,
        "@container/panel text-card-foreground",
        entered ? null : "animate-panel-in motion-reduce:animate-none",
      )}
      data-zerops-surface="mate-answer-wait"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setEntered(true);
      }}
    >
      <div className={RUN_NOW_LINE}>
        <MateFace
          className="justify-self-center"
          mark={false}
          size={24}
          state={activity?.face ?? "idle"}
          {...look}
        />
        <span className={cn(RUN_NOW_WORDS, RUN_NOW_HEAD)}>
          <span className={RUN_NOW_VERB}>
            {mateAnswerWaitLine(awaited.map(({ name }) => name))}
          </span>
        </span>
      </div>
      {/* One column no wider than the tray: a long question truncates, its state stays whole. */}
      <ul className={cn(RUN_BAND, "grid min-w-0 grid-cols-[minmax(0,1fr)]")}>
        {awaited.map((entry) => (
          <AwaitedAnswerRow awaited={entry} key={entry.id} named={several} />
        ))}
      </ul>
    </section>
  );
}

/**
 * A request a panel sent into this conversation (`fromPanel`): another Mate's proposal a person
 * approved, drawn as that request under whom it stands for and who approved it, never as the
 * person's own words.
 */
export function PanelMessageRow({
  row,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "panel-message" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const approver = useRecordedPerson(row.by);
  return (
    <SpeakerTurn
      face={<SendIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
      meta={approvedByWords(approver)}
      name={row.name === null ? "A request" : `${row.name}'s request`}
      other={{}}
      surface="panel-message"
      to={ctx.speaker.name}
      verb="to"
    >
      {/* The request's words are the proposing Mate's: a picture of its own is not read here. */}
      <WordsOfAnotherMateContext value={row.name ?? "another Mate"}>
        <ChatMarkdown
          cwd={ctx.markdownCwd}
          skills={ctx.skills}
          text={row.text}
          threadRef={ctx.threadRef ?? undefined}
          variant="answer"
        />
      </WordsOfAnotherMateContext>
    </SpeakerTurn>
  );
}
