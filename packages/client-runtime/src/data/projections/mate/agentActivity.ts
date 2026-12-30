/** The words and faces of a conversation's activity, from a shell or the engine's row. */
import type { NavigationConversationRow } from "@t3tools/shared/hqMates";
import {
  MATE_ANSWER_WAIT_MS,
  ThreadId,
  TurnId,
  type BackgroundWork,
  type ConversationStands,
  type EnvironmentId,
  type MateInterruption,
  type OrchestrationLatestTurn,
  type OrchestrationSession,
  type ThreadLiveStep,
  type ThreadMessagePreview,
} from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";
import { rowKind, rowStands, standsKind } from "@t3tools/shared/conversationKind";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import {
  maskSecrets,
  messagePreviewText,
  messageWords,
  pathNames,
} from "@t3tools/shared/messagePreview";
import {
  asksPerson,
  hasUnseenCompletion,
  mateMarkStateForThread,
  resolveThreadStatus,
  toneIdForKind,
  type ThreadStatus,
  type ThreadStatusKind,
} from "@t3tools/shared/threadStatus";
import {
  IMAGE_ONLY_BOOTSTRAP_PROMPT,
  isMateStandUpAsk,
  isSlashCommand,
  isUsageLimitResumePrompt,
} from "@t3tools/shared/userAsk";
import * as DateTime from "effect/DateTime";

import { scopedThreadKey, scopeThreadRef } from "../../../environment/scoped.ts";
import type { EnvironmentThreadShell } from "../../../state/models.ts";
import { mateStartQuestion } from "../../../zerops/mateNextStep.ts";
import { mateAnswerWaitLine } from "../../../zerops/model/mateMessage.ts";
import { matePose, type MatePoseFacts } from "../../../zerops/matePose.ts";
import { statusLabel, statusPulses } from "../../../zerops/statusPresentation.ts";
import {
  limitOnRow,
  projectMateLimit,
  type MateLimit,
  type MateLimitSource,
} from "../mateLimit.ts";

export interface ThreadStatusPill extends ThreadStatus {
  readonly label: string;
  readonly pulse: boolean;
}

export function threadStatusPill(status: ThreadStatus): ThreadStatusPill | null {
  const label = statusLabel(status.kind);
  return label === null ? null : { ...status, label, pulse: statusPulses(status.kind) };
}

interface LiveStepWords {
  readonly words: string;
}

export interface AgentActivityReading {
  readonly nowMs: number;
  readonly limit?: MateLimit | undefined;
  /** Use the run card's phrasing for a live step selected by this reader. */
  readonly liveStepWords: (step: ThreadLiveStep) => LiveStepWords;
}

/**
 * What a row reads of a chat: its shell's fields, of which HQ's overview of a Mate's main chat
 * carries exactly these — its turn's and session's bare facts, its previews' words.
 */
export type AgentActivityThread = Pick<
  EnvironmentThreadShell,
  | "id"
  | "environmentId"
  | "title"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "hasActionableProposedPlan"
  | "interactionMode"
  | "backgroundLiveness"
  | "backgroundWork"
  | "stopping"
  | "workedFrom"
  | "stands"
  | "pausedUntil"
  | "latestUserMessageAt"
  | "pendingAsk"
  | "updatedAt"
> & {
  readonly session: {
    readonly status: OrchestrationSession["status"];
    readonly activeTurnId?: OrchestrationSession["activeTurnId"] | undefined;
    readonly interruption?: OrchestrationSession["interruption"];
    readonly lastError: string | null;
    readonly usageLimitResetAt?: string | null | undefined;
    readonly providerName?: string | null;
    readonly updatedAt?: string | undefined;
  } | null;
  readonly latestTurn: Pick<
    OrchestrationLatestTurn,
    "turnId" | "state" | "requestedAt" | "startedAt" | "completedAt"
  > | null;
  readonly latestUserMessagePreview?:
    | Pick<ThreadMessagePreview, "text" | "from">
    | null
    | undefined;
  readonly latestMessagePreview?: Pick<ThreadMessagePreview, "role" | "text"> | null | undefined;
  readonly planProgress?: { readonly step: string } | null | undefined;
  readonly pendingQuestion?: string | null | undefined;
  readonly usagePause?:
    | { readonly resetsAt: string; readonly pausedAt?: string | undefined }
    | null
    | undefined;
  readonly liveStep?: ThreadLiveStep | null | undefined;
  readonly refusal?: MateLimitSource["refusal"];
};

export interface ZeropsAgentActivity {
  readonly interruption?: OrchestrationSession["interruption"];
  readonly threadId: ThreadId;
  readonly kind: ThreadStatusKind;
  /**
   * The status word and its tone, as the thread rows phrase it. Null when
   * idle: the phrase producer has no word for a thread with nothing going on,
   * and a Mate's row says "Idle" in its own voice.
   */
  readonly status: ThreadStatusPill | null;
  readonly face: MateMarkState;
  /**
   * What the Mate is on, or was last on: the running plan step while it
   * works, else the last task as the person asked it — idle included, so the
   * line under the name keeps saying what this Mate is about. The
   * conversation's title only where the shell holds no preview. Absent for
   * a conversation nobody has spoken into yet.
   */
  readonly subject: string | undefined;
  /**
   * When the Mate last did something (`agentActivityAt`): its run's start while it works, else
   * the later of its last run's end and the person's last message — never a restart's or a
   * rename's bump of the chat. What a row writes at its right edge, the way a messenger dates
   * its rows.
   */
  readonly at: string;
  /**
   * The first reported start of the current run, held in the Mate's activity (`runClockOf`).
   * Absent until its start is known and after the run ends.
   */
  readonly runSince?: string;
  /** The run whose start is held, shared by the engine row and the shell's turn. */
  readonly clockRunId?: string;
  /** Its date records conversation work, rather than an untouched chat's update. */
  readonly hasWork?: true | undefined;
  /**
   * The Mate's last words, quoted under the task — the reply to what the
   * subject asks. Absent while the person's message is the last thing said
   * (the subject already says it), and where the shell holds no preview.
   */
  readonly snippet: string | undefined;
  /**
   * The person's words are the last thing said and the run answering them
   * has not ended (`agentActivityAwaitsWords`): where the last words will
   * stand, the row holds its line for them.
   */
  readonly awaitingWords?: true;
  /**
   * The step the Mate is on right now, in the words its run's now line uses:
   * what the menu's third line says while it works. The server relays it;
   * absent where it relays none, and the row holds its dots.
   */
  readonly liveStep?: LiveStepWords;
  /**
   * Its turn is over and the helpers it launched work on (`agentActivityWaitsOnHelpers`): its run
   * card waits on them, and its row says so in the card's words, its clock stopped with its turn.
   */
  readonly waitsOnHelpers?: true;
  /**
   * What that work is, by name, where its engine row names it (`backgroundWorkWords`): its own
   * jobs apart from its helpers. Absent where nothing names it.
   */
  readonly backgroundWork?: BackgroundWork;
  /** Its latest turn: a Stop pressed under it speaks for that turn alone (`conversationStop`). */
  readonly turnId?: string;
  /**
   * A person's Stop is in force while it works — the Mate's row says so, or this tab's press
   * (`withStopPress`): its row says it is stopping, never what still runs.
   */
  readonly stopping?: true;
  /**
   * A Stop pressed now has something to end: work under way, or a run that waits on the person. One
   * that asks with no run on (a card on the Board) has nothing to stop.
   */
  readonly stoppable?: true;
  /**
   * The question the Mate waits on the person to answer, in its words: what a
   * needs-you row's third line says. The server relays it; absent while
   * nothing waits, or where it relays none (the row keeps its last words).
   */
  readonly question?: string | undefined;
  readonly asksFor?: "key" | "start";
  /**
   * The Mates whose answer to a message it sent has not come yet, by their own names (its row's
   * `awaits`): theirs to answer, never the person's — no "needs you", and any work of its wins.
   */
  readonly awaitsAnswer?: ReadonlyArray<string>;
  /** The first line of the error the Mate stopped on: a failed row's third line. */
  readonly errorLine?: string | undefined;
  /**
   * Its latest result — finished or failed — is newer than what the person has seen: this
   * device's visit (`hasUnseenCompletion`), under HQ's count where a Mate publishes its attention
   * (`mateUnread`). Its row's name is at 600 and a blue dot stands before its age until its
   * conversation is opened.
   */
  readonly unread: boolean;
  /** When the usage limit pausing it resets; absent while it is not paused. */
  readonly pausedUntil: string | undefined;
  /** A provider refusal can prove a limit without knowing its reset. */
  readonly limit?: MateLimit;
  readonly usageLimited?: boolean;
  readonly limitProvider?: string | undefined;
  /** A retained refusal record, independent of whether its deadline still applies. */
  readonly limitHistory?: { readonly provider: string; readonly resetsAt: string | null };
  /** Held source state is distinct from the current activity; it grants no actions. */
  readonly lastKnown?: Pick<
    ZeropsAgentActivity,
    | "kind"
    | "at"
    | "usageLimited"
    | "pausedUntil"
    | "limitProvider"
    | "errorLine"
    | "waitsOnHelpers"
  >;
  /** The conversation's scoped key — what its unsent draft is kept under. */
  readonly threadKey: string;
  /**
   * Its latest ask is the stand-up its person's sign-in sent (`MATE_STAND_UP_MESSAGE`): never their
   * words, so no subject or task, but its run is the Mate setting up, and its end no reply unseen.
   */
  readonly standUp?: true;
  /**
   * The last task as the person asked it, whatever the subject says
   * meanwhile — the menu row's second line while the subject names the step
   * the Mate is on.
   */
  readonly task: string | undefined;
  /**
   * Its latest ask, as its subject and task say it, is another Mate's message, its words already
   * led by that Mate's name (`ConversationRow.subjectFrom`): nobody of the person's side asked it.
   */
  readonly askedByMate?: true;
  /**
   * Its latest ask is a task's brief, which its subject and task say by the task's title
   * (`ConversationRow.subjectTask`): nobody typed it, so nobody is named as asking it.
   */
  readonly askedByTask?: true;
  /**
   * Its latest ask is HQ's notice to the Mate (`ConversationRow.subjectNotice`): nobody typed it,
   * so nobody is named as asking it.
   */
  readonly askedByNotice?: true;
  /**
   * Its latest ask is a connected assistant's, its words led by the assistant's name
   * (`ConversationRow.subjectAssistant`): its person asked through it, not here.
   */
  readonly askedByAssistant?: true;
  /**
   * Not a word of now (`restingActivity`): HQ's last word of a Mate it holds no live link of, or a
   * reading whose socket does not stand — its words and its time, at rest, with nothing only true
   * then.
   */
  readonly remembered?: true;
}

/**
 * The face a Mate wears wherever it is named — a row, a card, a conversation's
 * header, its home on the map. Asleep until its container is connected: a Mate
 * is known from its project's tags and its container's origin, seconds before
 * there is any conversation to resolve.
 * Connected with nothing resolved yet is idle, the floor of the same rule.
 *
 * Its pose for where it is in its life (`matePose`) is read here and nowhere else: waking while
 * it comes up and arrives (`mateArriving`), asleep where it did not come or while it goes. A
 * surface that draws a Mate passes what it knows of that (`pose`); without it, it is settled.
 */
export function mateFaceFor(
  connected: boolean,
  activity: Pick<ZeropsAgentActivity, "face"> | undefined,
  pose?: MatePoseFacts,
): MateMarkState {
  return matePose(connected ? (activity?.face ?? "idle") : "sleep", pose);
}

/**
 * The face of a Mate being created that the listing does not hold yet (`GroupFlowComing`), on
 * every surface that draws one: waking while it comes up, asleep once its birth stopped.
 */
export function mateBirthFace(failed: boolean): MateMarkState {
  return mateFaceFor(false, undefined, { life: failed ? "failed" : "coming" });
}

/**
 * The face a Mate wears for the viewer — the one rule of "waits on you", on every surface that
 * draws it (a row's face and amber dot, a folded heading, the waiting stack, the projects pages):
 *
 * A question follows who owns the Mate. A change's own row follows HQ's standing. The face
 * keeps the Mate's work visible while it runs.
 */
function mateFaceAwaitingReview(
  face: MateMarkState,
  reviewWaits: boolean,
  /**
   * Paused at its usage limit (`pausedUntil`): asleep, whatever its last turn said — its row
   * reads paused, and the review stays on its change's row under it.
   */
  paused: boolean,
  /** The viewer's own Mate (HQ's `waitsOnViewer`): only then does anything it waits on wait on them. */
  mine: boolean,
): MateMarkState {
  if (paused && face === "sleep") return face;
  if (!mine) return face === "needs" ? "idle" : face;
  return reviewWaits && face !== "working" ? "needs" : face;
}

/** A Mate's face as the reader's menu draws it from its activity: a remembered reading is at rest. */
export const menuFaceOf = (
  activity: Pick<ZeropsAgentActivity, "face" | "remembered"> | undefined,
): MateMarkState =>
  activity === undefined || activity.remembered === true ? "idle" : activity.face;

/**
 * The face a Mate wears wherever it is drawn (`mateFaceFor`), from what is known of it: awake while
 * its container is connected or a word of now says what it does — HQ's live word, a standing
 * socket's reading; a word at rest says nothing of now — and needing the person while its own
 * change waits for their review (`mateFaceAwaitingReview`). Stopped on an error it stands still:
 * its failure is no question — its row's red line and its face's double take say it.
 */
export function mateFaceOf(input: {
  readonly connected: boolean;
  readonly activity:
    | (Pick<ZeropsAgentActivity, "face" | "remembered"> & {
        readonly kind?: ThreadStatusKind;
        readonly pausedUntil?: string | undefined;
        readonly usageLimited?: boolean;
      })
    | undefined;
  readonly reviewWaits: boolean;
  /** The viewer's own Mate (HQ's `waitsOnViewer`). */
  readonly mine: boolean;
  /** Where it is in its life (`mateFaceFor`). */
  readonly pose?: MatePoseFacts | undefined;
  /**
   * An automated Mate free for its next task (`mateAutomation`'s `task: null`): at rest it wears
   * the quiet face, never its last task's end or a result nobody waits for — its line says the
   * task.
   */
  readonly free?: boolean | undefined;
}): MateMarkState {
  const live = input.activity?.remembered === true ? undefined : input.activity;
  const face = mateFaceAwaitingReview(
    mateFaceFor(input.connected || live !== undefined, live, input.pose),
    input.reviewWaits,
    live?.usageLimited === true || live?.pausedUntil !== undefined,
    input.mine,
  );
  if (input.free === true) return restingWhenFree(face);
  return input.activity?.kind === "failed" && face === "needs" ? "idle" : face;
}

/**
 * The face of an automated Mate free for its next task: at rest, the quiet one — never its last
 * task's end, nor a result nobody waits for; at work, asleep or arriving, its own.
 */
export function restingWhenFree(face: MateMarkState): MateMarkState {
  return face === "done" || face === "needs" ? "idle" : face;
}

/**
 * The face of a Mate a surface lists, from the facts its menu row reads: awake as its row says it
 * is up (`mateRow.up`), then `mateFaceOf` — so a change's row, a card and the menu never draw one
 * Mate with two faces, whether or not this tab holds a socket to it.
 */
export function listedMateFace(
  input: Omit<Parameters<typeof mateFaceOf>[0], "connected"> & { readonly up: boolean },
): MateMarkState {
  const { up, ...facts } = input;
  return mateFaceOf({ ...facts, connected: up });
}

export function agentActivitySnippet(
  thread: Pick<AgentActivityThread, "latestMessagePreview">,
): string | undefined {
  const preview = thread.latestMessagePreview;
  if (preview === undefined || preview === null || preview.role !== "assistant") return undefined;
  // A row is one line of words, never a secret: the preview is masked and made plain here, a
  // path said by its file's name as the conversation's chip says it.
  return pathNames(maskSecrets(messageWords(preview.text)));
}

/**
 * The person's words are the last thing said and no run has ended since they
 * were sent: the Mate is on them, or about to be — its last run over and the
 * next not running yet, the second after a message is sent.
 */
function agentActivityAwaitsWords(
  thread: Pick<AgentActivityThread, "latestMessagePreview" | "latestUserMessageAt" | "latestTurn">,
): boolean {
  const said = thread.latestMessagePreview;
  if (said === undefined || said === null || said.role === "assistant") return false;
  const asked = thread.latestUserMessageAt;
  if (asked === null) return false;
  const ended = thread.latestTurn?.completedAt ?? null;
  return ended === null || Date.parse(ended) < Date.parse(asked);
}

/**
 * When the Mate last did something a person would call activity: its run's start while it works,
 * else the later of its last run's end — finished, failed or cut — and the person's last message.
 * Never the chat's own record of a change (a rename, a restart, a version roll, a helper's word
 * bumps it), but for a chat nobody has spoken in, which has nothing else to date it by.
 */
function agentActivityAt(
  thread: Pick<AgentActivityThread, "latestTurn" | "latestUserMessageAt" | "updatedAt">,
): string {
  const turn = thread.latestTurn;
  const asked = thread.latestUserMessageAt;
  if (turn === null) return asked ?? thread.updatedAt;
  // A running turn's end can only be a mid-turn placeholder (the projector's word).
  if (turn.state === "running") return turn.startedAt ?? turn.requestedAt;
  const ranAt = turn.completedAt ?? turn.startedAt ?? turn.requestedAt;
  if (asked === null) return ranAt;
  return Date.parse(asked) > Date.parse(ranAt) ? asked : ranAt;
}

function agentActivitySubject(
  thread: Pick<
    AgentActivityThread,
    "title" | "planProgress" | "latestUserMessageAt" | "latestUserMessagePreview"
  >,
  kind: ThreadStatusKind,
): string | undefined {
  if (kind !== "idle") {
    const step = thread.planProgress?.step.trim();
    if (step !== undefined && step.length > 0) return maskSecrets(step);
  }
  // The last task, as the person put it — never a command to the harness or
  // the client's own placeholder for an image-only message, either of which
  // a preview may hold as the latest words.
  const asked = thread.latestUserMessagePreview;
  if (asked !== undefined && asked !== null && isPersonsWords(asked.text)) {
    return maskSecrets(asked.text);
  }
  // A conversation nobody has spoken into has a placeholder for a title, not
  // a subject: a Mate that was never asked anything has nothing it is about.
  if (thread.latestUserMessageAt === null) return undefined;
  // A title is the person's words as they wrote them: said as plain words, as a preview is.
  const title = thread.title.trim();
  return title.length > 0 && isPersonsWords(title)
    ? (messagePreviewText(title) ?? undefined)
    : undefined;
}

function isPersonsWords(text: string): boolean {
  const trimmed = text.trim();
  return (
    !isSlashCommand(trimmed) &&
    !isUsageLimitResumePrompt(trimmed) &&
    // The stand-up its person's sign-in sent on their behalf, never words they wrote.
    !isMateStandUpAsk(trimmed) &&
    trimmed !== IMAGE_ONLY_BOOTSTRAP_PROMPT
  );
}

/** What a Stop can do of a conversation: `stoppable` and `stopping`, from its shell or its row. */
const stopFacts = (kind: ThreadStatusKind, runOn: boolean, stopping: boolean | undefined) => ({
  ...(kind === "working" && stopping === true ? { stopping: true as const } : {}),
  ...(mateMarkStateForThread(kind, false) === "working" || (asksPerson(kind) && runOn)
    ? { stoppable: true as const }
    : {}),
});

/** Its turn is over and what it started works on, or what finished is being taken up. */
const ON_ITS_OWN: ReadonlySet<string> = new Set(["helpers", "taking-up"]);

/**
 * What the engine's own answer (`ConversationStands`) says of a conversation: its kind, its label
 * and what a Stop can do, whole from one record, so a shell and a row that carry the same answer
 * read alike. Null where it gave none this version knows: the reader's own rule stands.
 */
function toldActivity(stands: ConversationStands | undefined, unread: boolean) {
  const said = standsKind(stands);
  if (stands === undefined || said === null) return null;
  const { word, label } = stands.says;
  const kind: ThreadStatusKind = said === "idle" && unread ? "done" : said;
  const pill = threadStatusPill({ kind, toneId: toneIdForKind(kind) });
  return {
    kind,
    status:
      pill === null || said === "idle"
        ? pill
        : { ...pill, label: word === "queued" ? "Starting…" : label },
    stop: {
      ...(word === "stopping" ? { stopping: true as const } : {}),
      ...(stands.may.some(
        ({ act, not }) => (act === "stop" || act === "stop-again") && not === undefined,
      )
        ? { stoppable: true as const }
        : {}),
    },
    onItsOwn: ON_ITS_OWN.has(word),
  };
}

/**
 * What the Mate is up to in one chat: the same answer the environment's
 * entry gives for its main chat, for any chat — a conversation's header
 * speaks for the chat it heads.
 */
export function threadAgentActivity(
  thread: AgentActivityThread,
  lastVisitedAt: string | undefined,
  { nowMs, liveStepWords, limit: held }: AgentActivityReading,
): ZeropsAgentActivity {
  const standUp = isMateStandUpAsk(thread.latestUserMessagePreview?.text.trim() ?? "");
  // The stand-up's end is no reply the person has not seen: its turn is drawn out of their sight.
  const visitedAt = standUp ? (thread.latestTurn?.completedAt ?? lastVisitedAt) : lastVisitedAt;
  const visited = visitedAt == null ? {} : { lastVisitedAt: visitedAt };
  const unread = hasUnseenCompletion({ latestTurn: thread.latestTurn, ...visited });
  const told = toldActivity(thread.stands, unread);
  // Its own answer says its limit too: one read elsewhere may be of another record.
  const limit = limitOnRow(
    told === null && held !== undefined ? held : projectMateLimit(thread, nowMs),
  );
  const usageLimited = limit.kind === "limited";
  const own = resolveThreadStatus({ ...thread, ...visited }, limit.kind);
  const resolved = told ?? { kind: own.kind, status: threadStatusPill(own) };
  const turnId =
    (told === null ? undefined : thread.session?.activeTurnId) ?? thread.latestTurn?.turnId;
  return {
    threadId: thread.id,
    interruption: thread.session?.interruption ?? null,
    kind: resolved.kind,
    status: resolved.status,
    face: mateMarkStateForThread(resolved.kind, usageLimited),
    subject: agentActivitySubject(thread, resolved.kind),
    at: agentActivityAt(thread),
    ...(thread.latestTurn !== null || thread.latestUserMessageAt !== null
      ? { hasWork: true as const }
      : {}),
    ...(turnId === undefined ? {} : { turnId }),
    ...(told === null
      ? stopFacts(resolved.kind, thread.session?.status === "running", thread.stopping)
      : told.stop),
    snippet: agentActivitySnippet(thread),
    ...(agentActivityAwaitsWords(thread) ? { awaitingWords: true as const } : {}),
    unread,
    limit,
    pausedUntil: usageLimited ? (limit.resetsAt ?? undefined) : undefined,
    usageLimited,
    limitProvider: usageLimited ? limit.provider : undefined,
    ...(limit.kind !== "none"
      ? { limitHistory: { provider: limit.provider, resetsAt: limit.resetsAt } }
      : {}),
    threadKey: scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    ...(standUp ? { standUp: true as const } : {}),
    task: agentActivitySubject(thread, "idle"),
    // Whose words its ask is, where its preview says they are not the person's.
    ...(thread.latestUserMessagePreview?.from === "task" ? { askedByTask: true as const } : {}),
    ...(thread.latestUserMessagePreview?.from === "mate" ? { askedByMate: true as const } : {}),
    ...(thread.latestUserMessagePreview?.from === "notice" ? { askedByNotice: true as const } : {}),
    ...(thread.latestUserMessagePreview?.from === "assistant"
      ? { askedByAssistant: true as const }
      : {}),
    ...agentActivityLiveStep(thread, resolved.kind, liveStepWords),
    ...((told?.onItsOwn ?? agentActivityWaitsOnHelpers(thread, resolved.kind))
      ? {
          waitsOnHelpers: true as const,
          ...(thread.backgroundWork === undefined ? {} : { backgroundWork: thread.backgroundWork }),
        }
      : {}),
    ...agentActivityQuestion(thread, resolved.kind),
    ...(resolved.kind === "input" && thread.pendingAsk === "key"
      ? { asksFor: "key" as const }
      : {}),
    ...startActivity(resolved.kind === "input" ? thread.pendingAsk : undefined),
    ...(limit.kind === "expired" ? {} : agentActivityErrorLine(thread, resolved.kind)),
  };
}

function startActivity(pendingAsk: AgentActivityThread["pendingAsk"]) {
  const question = mateStartQuestion(pendingAsk);
  return question === undefined ? {} : { asksFor: "start" as const, question: question.words };
}

/**
 * Whether it works only on its helpers: no turn runs, and the server holds
 * helpers live (run 11, D8: the menu read "Working on a reply" while the
 * card said "Waiting for its subagents").
 */
function agentActivityWaitsOnHelpers(
  thread: Pick<AgentActivityThread, "backgroundLiveness" | "session" | "latestTurn">,
  kind: ThreadStatusKind,
): boolean {
  return (
    kind === "working" &&
    thread.backgroundLiveness === "working" &&
    thread.session?.status !== "running" &&
    thread.latestTurn?.state !== "running"
  );
}

/**
 * The step it is on, in its run card's words (`liveStepWords`), while it
 * works and a step is relayed. With none relayed the row holds its dots.
 */
function agentActivityLiveStep(
  thread: Pick<AgentActivityThread, "liveStep">,
  kind: ThreadStatusKind,
  liveStepWords: AgentActivityReading["liveStepWords"],
): { readonly liveStep?: LiveStepWords } {
  const step = thread.liveStep ?? undefined;
  if (kind !== "working" || step === undefined) return {};
  return { liveStep: liveStepWords(step) };
}

/**
 * What it asks the person while it waits on them: a question, or what an
 * approval would let it do ("May I run …?"). Quoted by the server the way a
 * preview is; absent where none is relayed.
 */
function agentActivityQuestion(
  thread: Pick<AgentActivityThread, "pendingQuestion">,
  kind: ThreadStatusKind,
): { readonly question?: string } {
  if (!asksPerson(kind)) return {};
  const question = thread.pendingQuestion?.trim();
  return question === undefined || question.length === 0 ? {} : { question };
}

/**
 * The error's first line, while the Mate stands stopped on it; a sign-in failure in the row's
 * words — under the Mate's name, what the person signs in to.
 */
function agentActivityErrorLine(
  thread: Pick<AgentActivityThread, "session">,
  kind: ThreadStatusKind,
): { readonly errorLine?: string } {
  if (kind !== "failed") return {};
  const first = thread.session?.lastError
    ?.split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (first === undefined) return {};
  return { errorLine: maskSecrets(first) };
}

/**
 * An activity as last told, with nothing only true now — at rest, no status, no step, no
 * error, no pause — so no clock ticks and no *Stop* is offered from it. Its last-known question
 * stays readable beside the source's stale indication until a newer answer replaces it.
 */
export function restingActivity(activity: ZeropsAgentActivity): ZeropsAgentActivity {
  if (activity.remembered === true) return activity;
  const {
    liveStep: _step,
    waitsOnHelpers: _helpers,
    backgroundWork: _work,
    stoppable: _stoppable,
    errorLine: _error,
    runSince: _runSince,
    clockRunId: _clockRunId,
    ...words
  } = activity;
  return {
    ...words,
    kind: "idle",
    status: null,
    face: "idle",
    pausedUntil: undefined,
    usageLimited: false,
    remembered: true,
    limitProvider: undefined,
    lastKnown: {
      kind: activity.kind,
      at: activity.at,
      usageLimited: activity.usageLimited === true,
      pausedUntil: activity.pausedUntil,
      limitProvider: activity.limitProvider,
      errorLine: activity.errorLine,
      ...(activity.waitsOnHelpers === true ? { waitsOnHelpers: true as const } : {}),
    },
  };
}

/**
 * The activity, where it is a word of now — HQ's live word, a standing socket's reading — and not
 * one at rest (`restingActivity`), which says nothing of what the Mate does now.
 */
export function activityOfNow(
  activity: ZeropsAgentActivity | undefined,
): ZeropsAgentActivity | undefined {
  return activity?.remembered === true ? undefined : activity;
}

/**
 * An engine Mate's activity off its own conversation row (`ConversationRow`, which HQ relays in
 * the overview's `conversations`): the engine already says what the conversation is on, so the
 * row's state is the kind — nothing is resolved again from turn and session literals.
 */
const isoOf = (millis: number) => DateTime.formatIso(DateTime.makeUnsafe(millis));

/** The later of two instants, either of which may not have happened. */
const laterOf = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

const firstLine = (text: string): string | undefined =>
  text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);

/**
 * The restart that cut a row's last run and left it waiting for its person, as the interruption a
 * shell carries of the same cut: the row's run is its turn, the restart its run's end names (a
 * plain restart where the end names none). A run the Mate carries on by itself, or one already
 * continued, is no such interruption.
 */
export function rowInterruption(row: NavigationConversationRow): MateInterruption | null {
  const run = row.latestRun;
  const end = run?.end;
  if (run == null || end?.kind !== "cut-by-restart") return null;
  if (end.continuedBy !== null || end.notContinued === undefined) return null;
  return {
    turnId: TurnId.make(run.id),
    restart: end.restart ?? { cause: "restarted", at: null },
    continuation: "manual",
  };
}

/**
 * What an engine Mate is up to in one conversation, from its row and this device's visit; its
 * usage limit is the row's own pause (`projectMateLimit`), or the one `limit` holds of it.
 */
export function rowAgentActivity(
  row: NavigationConversationRow,
  environmentId: EnvironmentId,
  lastVisitedAt: string | undefined,
  { nowMs, liveStepWords, limit: held }: AgentActivityReading,
  main?: MateLiveView["main"],
): ZeropsAgentActivity {
  const { state } = row;
  const threadId = ThreadId.make(row.conversationId);
  const endedAt = row.latestRun?.endedAt ?? null;
  const standUp = row.subject !== null && isMateStandUpAsk(row.subject.trim());
  // The stand-up's end is no reply the person has not seen: its run is drawn out of their sight.
  const unread =
    !standUp &&
    hasUnseenCompletion({
      latestTurn: endedAt === null ? null : { completedAt: isoOf(endedAt) },
      lastVisitedAt,
    });
  const told = toldActivity(rowStands(row), unread);
  const limit = limitOnRow(
    told === null && held !== undefined
      ? held
      : projectMateLimit({ engineRow: row, latestTurn: null, session: null }, nowMs),
  );
  const of = rowKind(state);
  const kind: ThreadStatusKind = told?.kind ?? (of === "idle" && unread ? "done" : of);
  const usageLimited = limit.kind === "limited";
  const asked = row.subject === null ? null : { text: row.subject };
  const words = {
    title: "",
    planProgress: null,
    latestUserMessageAt: asked === null ? null : isoOf(row.at),
    latestUserMessagePreview: asked,
  };
  const question = state.kind === "waiting" && asksPerson(kind) ? state.words?.trim() : undefined;
  const errorLine = state.kind === "failed" ? firstLine(state.errorLine) : undefined;
  const turn = row.activeRunId ?? row.latestRun?.id;
  return {
    threadId,
    interruption: rowInterruption(row),
    // The run at work names its turn, never one that waits behind it (the latest run may): a Stop
    // pressed on its row speaks for that turn alone, as one pressed in the open conversation does;
    // the engine follows a run joined or taken back.
    ...(turn === undefined ? {} : { turnId: TurnId.make(turn) }),
    ...(told?.stop ??
      stopFacts(
        kind,
        row.activeRunId !== null,
        state.kind === "working" ? state.stopping : undefined,
      )),
    kind,
    status: told === null ? threadStatusPill({ kind, toneId: toneIdForKind(kind) }) : told.status,
    face: mateMarkStateForThread(kind, usageLimited),
    subject: agentActivitySubject(words, kind),
    // Its run's start while on it; while one waits, the question's or its last run's end,
    // whichever came later — a wait outlives the runs that go on under it; else its last run's
    // end. The row's own `at` moves with anything the engine records — a restart included — so
    // it dates only a conversation that never ran.
    at: isoOf(
      state.kind === "working" || state.kind === "queued"
        ? state.since
        : state.kind === "waiting"
          ? (laterOf(row.askedAt, endedAt) ?? row.at)
          : (endedAt ?? row.at),
    ),
    ...(row.latestRun !== null || row.subject !== null ? { hasWork: true as const } : {}),
    // Queued: the person's words are the last thing said, and the reply stands where they will.
    snippet:
      state.kind === "queued" || row.snippet === null
        ? undefined
        : pathNames(maskSecrets(messageWords(row.snippet))),
    ...(state.kind === "queued" ? { awaitingWords: true as const } : {}),
    unread,
    limit,
    pausedUntil: usageLimited ? (limit.resetsAt ?? undefined) : undefined,
    usageLimited,
    limitProvider: usageLimited ? limit.provider : undefined,
    ...(limit.kind !== "none"
      ? { limitHistory: { provider: limit.provider, resetsAt: limit.resetsAt } }
      : {}),
    threadKey: scopedThreadKey(scopeThreadRef(environmentId, threadId)),
    ...(standUp ? { standUp: true as const } : {}),
    task: agentActivitySubject(words, "idle"),
    ...(row.subjectFrom === undefined ? {} : { askedByMate: true as const }),
    ...(row.subjectTask === true ? { askedByTask: true as const } : {}),
    ...(row.subjectNotice === true ? { askedByNotice: true as const } : {}),
    ...(row.subjectAssistant === true ? { askedByAssistant: true as const } : {}),
    // Engine rows own state and words; their matching overview still owns the live step.
    ...agentActivityLiveStep(main?.id === threadId ? main : {}, kind, liveStepWords),
    ...((told?.onItsOwn ?? (state.kind === "working" && state.waitsOnHelpers))
      ? {
          waitsOnHelpers: true as const,
          ...(state.kind !== "working" || state.work === undefined
            ? {}
            : { backgroundWork: state.work }),
        }
      : {}),
    ...(question === undefined || question.length === 0 ? {} : { question }),
    ...(errorLine === undefined ? {} : { errorLine: maskSecrets(errorLine) }),
    ...(state.kind === "waiting" && state.on === "vault" ? { asksFor: "key" as const } : {}),
    ...startActivity(state.kind === "waiting" && state.on === "start" ? "start" : undefined),
    // Shown for a day at most, as of each time the row is read again.
    ...awaitsAnswerOf(row, nowMs),
  };
}

/** The Mates a row still waits on, sent less than `MATE_ANSWER_WAIT_MS` ago. */
const awaitsAnswerOf = (row: NavigationConversationRow, nowMs: number) => {
  const names = (row.awaits ?? []).flatMap((awaited) =>
    nowMs - awaited.since < MATE_ANSWER_WAIT_MS ? [awaited.mateName] : [],
  );
  return names.length === 0 ? {} : { awaitsAnswer: names };
};

/**
 * What a Mate at rest waits on of other Mates, in a row's quiet words ("Waiting for Fia's answer");
 * none while it works, waits on its person, stopped on an error or sleeps at a limit: those win.
 */
export function answerAwaitedWords(activity: ZeropsAgentActivity | undefined): string | undefined {
  if (activity?.awaitsAnswer === undefined || activity.usageLimited) return undefined;
  if (activity.kind !== "idle" && activity.kind !== "done") return undefined;
  return mateAnswerWaitLine(activity.awaitsAnswer);
}
