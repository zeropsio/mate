/**
 * The dark launch's façade (coexist §4.2): a conversation the Mate engine holds, as the V1 thread
 * shell HQ's overview already reads. The engine row says what the conversation does. The shell
 * carries that state in V1's literals, with the turn and preview details each reader needs.
 *
 * Pure: the caller reads the engine's views.
 *
 * @module engineOverview
 */
import {
  ConversationId,
  DEFAULT_MODEL,
  MATE_ATTENTION_IDS_MAX,
  MATE_ENGINE_PROTOCOLS,
  MATE_TASKS_CONVERSATION_ID,
  mateTaskIdOfConversation,
  DEFAULT_PROVIDER_INTERACTION_MODE,
  FIRST_CREW_ID,
  isRefusedAttempt,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  TurnId,
  type ConversationRow,
  type ConversationRowState,
  type CrewSnapshot,
  type MateAttentionRefusedKey,
  type MateAttentionRepo,
  type OrchestrationLatestTurn,
  type OrchestrationSession,
  type OrchestrationShellSnapshot,
  type OrchestrationThreadShell,
} from "@t3tools/contracts";

import { conversationAtWork } from "@t3tools/client-runtime/zerops/work/turnSubject";
import { crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { CREW_LANE_BRANCH_PREFIX } from "@t3tools/shared/crewBranches";
import { firstLineWords, messagePreviewText } from "@t3tools/shared/messagePreview";
import { openCodeKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { taskQuestionOf } from "@t3tools/shared/taskQuestion";
import { userAskPreviewText } from "@t3tools/shared/userAsk";

import {
  attributedLine,
  brokeOffLine,
  conversationRowOf,
  NO_PROPOSALS,
  type ProposalCard,
  type ProposalCards,
  pauseOf,
  rowStateOf,
  type ConversationView,
  type MateEngineService,
  type ReleaseAsk,
  type ScheduleProposal,
  type ScheduleProposals,
  type SendCard,
  type SendCards,
  lastEndedSettled,
  turnStateOfEnd,
  type ViewUnreadable,
  type ViewRun,
  waitedOn,
} from "../engine/MateEngine.ts";
import type { McpSetUpNow } from "./mcp/mcpSetUp.ts";
import type {
  InventoryBinding,
  InventoryCrewCopy,
  InventoryWriters,
} from "./hqInventory/composeInventory.ts";

/** The project an engine conversation's shell names: the engine keeps no V1 project. */
const ENGINE_PROJECT_ID = ProjectId.make("mate-engine");

export function inventoryWritersOf(
  engine: Pick<MateEngineService, "conversations">,
  crewSnapshots: Effect.Effect<ReadonlyArray<CrewSnapshot>>,
): Effect.Effect<InventoryWriters | undefined> {
  return Effect.gen(function* () {
    const [conversations, snapshots] = yield* Effect.all([engine.conversations, crewSnapshots]);
    if (!conversations.complete) return undefined;
    const running = new Set(
      conversations.views.flatMap((view) => (view.activeRun === null ? [] : [view.conversationId])),
    );
    return {
      bindings: conversations.views.flatMap((view) =>
        view.leases.flatMap((lease): ReadonlyArray<InventoryBinding> =>
          lease.branch === null
            ? []
            : [{ alias: lease.alias, conversationId: view.conversationId, branch: lease.branch }],
        ),
      ),
      runs: conversations.views.flatMap((view) => {
        const live = running.has(view.conversationId);
        if (!live && !view.hasLiveHelpers) return [];
        // A live helper has no branch observation of its own. Only one bound Draft can identify it.
        const helpersOnDraft =
          view.hasLiveHelpers === true &&
          new Set(view.leases.map(({ branch, repo }) => JSON.stringify([repo, branch]))).size === 1;
        return [{ conversationId: view.conversationId, running: live, helpersOnDraft }];
      }),
      crew: snapshots.flatMap((snapshot) => {
        const pieceBranch = crewRunRead(snapshot).active?.draft?.branch;
        return snapshot.crewmates.flatMap((member): ReadonlyArray<InventoryCrewCopy> => {
          if (member.host === null || member.lane === null) return [];
          const conversation = member.conversationId ?? member.currentThreadId;
          const copy = {
            host: member.host,
            branch: member.lane.branch,
            handle: member.handle,
            name: member.displayName,
            ...(member.openTaskId === null ? {} : { taskId: member.openTaskId }),
            ...(pieceBranch === undefined ? {} : { pieceBranch }),
            running: conversation !== null && running.has(ConversationId.make(conversation)),
          };
          // A Mate's first crew made its copies before a branch named its crew. The crew no longer
          // finds such a copy, yet the copy and the work in it are still that crewmate's.
          return snapshot.crewId === FIRST_CREW_ID && member.lane.state === "missing"
            ? [copy, { ...copy, branch: `${CREW_LANE_BRANCH_PREFIX}${member.handle}` }]
            : [copy];
        });
      }),
    };
  });
}

const iso = (millis: number) => DateTime.formatIso(DateTime.makeUnsafe(millis));

/** A text a shell holds, which the contract never lets be empty: its first line, trimmed. */
const lineOf = (text: string | undefined): string | null => {
  const line = text
    ?.split("\n")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  return line === undefined ? null : line;
};

/**
 * What a conversation is called: the person's first line that has words (`firstLineWords`), as the
 * engine's row says its subject. A raw line put backticks in the menu's subject.
 */
const titleOf = (text: string | undefined): string | null =>
  text === undefined ? null : firstLineWords(text);

/**
 * A conversation's title from its latest ask, whoever made it: another Mate's message reads
 * "<Mate>: …", an answer that woke it "<Mate> answered: …".
 */
const saidTitleOf = (said: ConversationView["latestAsk"]): string | null => {
  const line = titleOf(said?.text);
  return line === null ? null : attributedLine(line, said?.mateMessage);
};

/**
 * The run a shell's latest turn is: the one on; while a usage limit or an archive holds the queue,
 * the run it ended (a held message is not working); else the next queued, else the last that ended.
 */
const latestRunOf = (view: ConversationView): ViewRun | null => {
  const held = view.pausedUntil !== null || view.archived;
  return view.activeRun ?? (held ? view.lastEnded : (view.queued[0] ?? view.lastEnded));
};

/** A run's turn in V1's literals: on (`running`), or how it ended. */
const turnOf = (run: ViewRun, settled: boolean): OrchestrationLatestTurn => {
  const turn = {
    turnId: TurnId.make(run.id),
    requestedAt: iso(run.queuedAt),
    startedAt: run.startedAt === null ? null : iso(run.startedAt),
    assistantMessageId: null,
  };
  if (run.end === null) return { ...turn, state: "running", completedAt: null };
  const completedAt = run.endedAt === null ? null : iso(run.endedAt);
  // V1's literals have no word for an end this build does not know.
  return { ...turn, state: turnStateOfEnd(run.end, settled) ?? "interrupted", completedAt };
};

/** A row's state in the literals of the V1 shell. */
function shellStateOf(state: ConversationRowState, view: ConversationView) {
  const approval = state.kind === "waiting" && state.on === "approval";
  // V1 has no plan offer outside plan mode. A plan ask is still an input to answer.
  const input = state.kind === "waiting" && state.on !== "approval";
  const pause = pauseOf(view);
  const background = state.kind === "working" && state.waitsOnHelpers;
  const statuses = {
    idle: "ready",
    queued: "starting",
    working: background ? "ready" : "running",
    waiting: view.activeRun === null ? "ready" : "running",
    paused: "ready",
    failed: "error",
    unknown: "ready",
  } satisfies Record<ConversationRowState["kind"], OrchestrationSession["status"]>;
  return {
    status: statuses[state.kind],
    lastError: state.kind === "failed" ? lineOf(state.errorLine) : null,
    hasPendingApprovals: approval,
    hasPendingUserInput: input,
    backgroundLiveness: background ? ("working" as const) : null,
    pendingQuestion: state.kind === "waiting" ? lineOf(state.words ?? undefined) : null,
    usagePause:
      state.kind === "paused" && pause?.resetsAt != null
        ? {
            resetsAt: iso(pause.resetsAt),
            window: "usage",
            held: view.queued.length,
            pausedAt: iso(view.lastEnded?.endedAt ?? view.updatedAt),
            autoResume: true,
          }
        : null,
  };
}

/** Whether the run is a task's: in the tasks' one conversation, its runs' principal says so. */
const isTaskRun = (run: ViewRun | null): boolean => run?.principal.kind === "task";

/**
 * The agent's words as a summary: a task's agent asking a person ends on a `QUESTION:` line the
 * task's source shows; a summary drops it, or reads the question alone when nothing came before.
 * In the tasks' one conversation the words are a task's when its latest run is.
 */
const summaryOf = (view: ConversationView, text: string): string => {
  const ofTask =
    mateTaskIdOfConversation(view.conversationId) !== undefined ||
    (view.conversationId === MATE_TASKS_CONVERSATION_ID && isTaskRun(latestRunOf(view)));
  if (!ofTask) return text;
  const { question, rest } = taskQuestionOf(text);
  return question === undefined || rest !== "" ? rest : question;
};

function shellOf(view: ConversationView, state: ConversationRowState): OrchestrationThreadShell {
  const at = iso(view.updatedAt);
  const run = latestRunOf(view);
  const { status, lastError, ...shellState } = shellStateOf(state, view);
  const person = view.lastPerson;
  const agent = view.lastAgent;
  // Its title, from the latest ask: what the person typed (a page's request for them never names
  // it) or another Mate's message, said as its. The tasks' one conversation is named by the task
  // at work (its brief's first line), and Tasks between.
  const personLine =
    view.conversationId === MATE_TASKS_CONVERSATION_ID
      ? view.activeRun !== null || view.queued.length > 0
        ? (titleOf(view.lastAsked?.text) ?? "Tasks")
        : "Tasks"
      : saidTitleOf(view.latestAsk);
  // Each message as V1's shell previews it (`threadMessagePreviewFromSource`).
  const agentText = agent === null ? null : messagePreviewText(summaryOf(view, agent.text));
  const personText = person === null ? null : userAskPreviewText(person);
  const latest =
    agent !== null && agentText !== null && (person === null || agent.at >= person.at)
      ? { role: "assistant" as const, text: agentText, createdAt: iso(agent.at) }
      : person !== null && personText !== null
        ? { role: "user" as const, text: personText, createdAt: iso(person.at) }
        : null;
  const call = view.liveCall;
  // A crewmate's conversation is its crew's: it speaks through the crew, never as a chat of the
  // person's (`crew-<crew>-<handle>-<n>`).
  const profile = view.agent?.profile;
  const crewmate = profile?.kind === "crewmate" ? profile : undefined;
  return {
    ...(crewmate === undefined
      ? {}
      : {
          crew: {
            crew: view.conversationId.split("-")[1] ?? "main",
            crewmate: crewmate.id,
            stint: 1,
          } as OrchestrationThreadShell["crew"],
        }),
    id: ThreadId.make(view.conversationId),
    projectId: ENGINE_PROJECT_ID,
    title: personLine ?? "New thread",
    modelSelection: {
      instanceId: ProviderInstanceId.make(view.agent?.instanceId ?? "claudeAgent"),
      model: view.agent?.model ?? DEFAULT_MODEL,
    },
    runtimeMode: "full-access",
    interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
    branch: null,
    worktreePath: null,
    // The pool container its agent leased: never its worktree, which T3 removes with the thread.
    leases: view.leases,
    latestTurn: run === null ? null : turnOf(run, lastEndedSettled(view)),
    createdAt: iso(view.createdAt),
    updatedAt: at,
    archivedAt: view.archived ? at : null,
    settledOverride: null,
    settledAt: null,
    session:
      run === null && state.kind === "idle"
        ? null
        : {
            threadId: ThreadId.make(view.conversationId),
            providerName: view.agent?.driver ?? null,
            ...(view.agent === null
              ? {}
              : { providerInstanceId: ProviderInstanceId.make(view.agent.instanceId) }),
            runtimeMode: "full-access",
            activeTurnId: view.activeRun === null ? null : TurnId.make(view.activeRun.id),
            updatedAt: at,
            status,
            lastError,
          },
    latestUserMessageAt: person === null ? null : iso(person.at),
    latestMessagePreview: latest,
    latestUserMessagePreview:
      person === null || personText === null
        ? null
        : { role: "user", text: personText, createdAt: iso(person.at) },
    hasActionableProposedPlan: false,
    ...shellState,
    ...(call === null || view.activeRun?.state !== "running"
      ? {}
      : {
          liveStep: {
            kind: "calls" as const,
            since: iso(call.at),
            calls: [
              {
                id: `${view.activeRun.id}.call`,
                activityKind: "tool.updated",
                itemType: "dynamic_tool_call",
                title: lineOf(call.words ?? undefined) ?? call.tool,
                toolName: call.tool,
                startedAt: iso(call.at),
              },
            ],
          },
        }),
  };
}

export interface EngineChat {
  readonly shell: OrchestrationThreadShell;
  readonly state: ConversationRowState;
  readonly stands?: NonNullable<ConversationRow["stands"]>;
  /** The open request a `waiting` state waits on the person for (`waitedOn`). */
  readonly ask?: string;
  /** The turn that asked it, which later turns may have followed. */
  readonly askTurn?: TurnId;
  /** Its last send was refused over whose login it is: its sender's alone, never shared attention. */
  readonly personal?: true;
  /**
   * Where its last send was refused over whose login it is, so nothing was worked on: the turn that
   * finished before it, if any. Else its finished turn is the shell's latest.
   */
  readonly finished?: Pick<OrchestrationLatestTurn, "turnId" | "completedAt"> | null;
  /** Its questions to other Mates on cards a person sends, where the attention read them. */
  readonly sends?: ReadonlyArray<SendCard>;
  /** The release its newest release card asks for, once that card stands, where the attention read it. */
  readonly release?: ReleaseAsk;
  /** Its open questions about a repository's GitHub, where the attention read them. */
  readonly repos?: ReadonlyArray<Omit<MateAttentionRepo, "threadId">>;
  /** The schedules it proposes on cards nobody set aside, where the attention read them. */
  readonly schedules?: ReadonlyArray<ScheduleProposal>;
  /** The changes it proposes on cards a person decides; absent until the attention read them. */
  readonly proposals?: ReadonlyArray<ProposalCard["ask"]>;
  /** The provider that refused the organization's key in its last ended run, also while the next one runs. Dated by when
   * that run began, as it worked on the key of then. */
  readonly refusedKey?: MateAttentionRefusedKey;
}

const refusedKeyOf = ({
  lastEnded,
  updatedAt,
}: ConversationView): Pick<EngineChat, "refusedKey"> => {
  const refused = openCodeKeyRefused(brokeOffLine(lastEnded?.end ?? null));
  return refused?.whose !== "organization"
    ? {}
    : {
        refusedKey: {
          provider: refused.provider.id,
          since: iso(lastEnded?.startedAt ?? updatedAt),
        },
      };
};

/** The view's open questions about a repository's GitHub, which HQ asks whoever may answer. */
const reposOf = (view: ConversationView): Pick<EngineChat, "repos"> => {
  const repos = view.openRequests.flatMap(({ id, at, ask }) => {
    if (ask.kind !== "origin" && ask.kind !== "mirror") return [];
    const { repo } = ask;
    return [
      {
        id,
        on: ask.kind,
        repo,
        ...(ask.kind === "origin" ? { url: ask.url } : {}),
        since: iso(at),
      },
    ];
  });
  return repos.length === 0 ? {} : { repos };
};

const askOf = (view: ConversationView): Pick<EngineChat, "ask" | "askTurn"> => {
  if (view.stands) {
    const ask = view.stands.may.find((choice) =>
      ["approve", "decline", "answer", "card", "dismiss"].includes(choice.act),
    )?.basis;
    if (ask === undefined) return {};
    // One asked again is named by when, too (`<request>@<time>`).
    const from = view.openRequests.find(({ id }) => ask === id || ask.startsWith(id + "@"));
    return from === undefined ? { ask } : { ask, askTurn: TurnId.make(from.runId) };
  }
  const request = waitedOn(view)?.request;
  if (request === undefined) return {};
  // HQ rings once for an id: one opened again, its answer lost, asks its person anew.
  const again = request.reopenedAt === undefined ? "" : `@${request.reopenedAt}`;
  return { ask: `${request.id}${again}` };
};

/** One view supplies the row's state and the shell that carries it. */
export function engineChatOf(view: ConversationView, state = rowStateOf(view)): EngineChat {
  const refused = isRefusedAttempt(view.lastEnded?.end);
  return {
    shell: shellOf(view, state),
    state,
    ...(view.stands ? { stands: view.stands } : {}),
    ...(refused
      ? { finished: view.lastWorked === undefined ? null : turnOf(view.lastWorked, false) }
      : {}),
    ...(refused && ["not-yours", "signed-out"].includes(view.stands?.says.word ?? "")
      ? { personal: true as const }
      : {}),
    ...askOf(view),
  };
}

export const engineShellOf = (view: ConversationView): OrchestrationThreadShell =>
  engineChatOf(view).shell;

/** The archive's shell format, including the project Settings uses to group its rows. */
export const engineArchiveSnapshotOf = (
  archived: Effect.Success<ReturnType<MateEngineService["wire"]["readArchived"]>>,
  workspaceRoot: string,
): OrchestrationShellSnapshot => {
  const threads = archived.map(({ view, archivedAt }) => ({
    ...engineShellOf(view),
    archivedAt,
  }));
  const updatedAt = threads.reduce(
    (latest, thread) => (thread.updatedAt > latest ? thread.updatedAt : latest),
    "1970-01-01T00:00:00.000Z",
  );
  return {
    snapshotSequence: 0,
    projects:
      threads.length === 0
        ? []
        : [
            {
              id: ENGINE_PROJECT_ID,
              title: "Mate",
              workspaceRoot,
              defaultModelSelection: null,
              scripts: [],
              createdAt: threads.reduce(
                (earliest, thread) => (thread.createdAt < earliest ? thread.createdAt : earliest),
                updatedAt,
              ),
              updatedAt,
            },
          ],
    threads,
    updatedAt,
  };
};

/** Where HQ's overview and the attention read the Mate's chats, and learn that they moved. */
export interface ChatsSource {
  readonly current: Effect.Effect<{
    readonly threads: ReadonlyArray<EngineChat>;
    readonly conversations: ReadonlyArray<ConversationRow>;
    readonly incomplete?: true;
  }>;
  readonly domainEvents: Stream.Stream<unknown>;
  /** The engine the rows are of, by the protocol they speak. */
  readonly engine: { readonly protocol: number };
}

/** The Mate's environment and this start's epoch: the revision every engine row carries. */
export type RowRevision = { readonly environmentId: string; readonly epoch: number };

/**
 * The Mate's chats: the engine's conversations, and their commits — as the façade's thread shells
 * and as the engine's own rows at `revision`.
 */
export const chatsSource = (
  engine: MateEngineService,
  revision: Effect.Effect<RowRevision>,
): ChatsSource => ({
  domainEvents: engine.changes,
  // The person's conversations, as the shells' list reads them: a crewmate's speaks through
  // the crew, an archived one is gone.
  current: Effect.gen(function* () {
    const { environmentId, epoch } = yield* revision;
    const { views, complete } = yield* engine.conversations;
    const threads: EngineChat[] = [];
    const conversations: ConversationRow[] = [];
    for (const view of views) {
      if (view.archived || view.agent?.profile.kind === "crewmate") {
        threads.push(engineChatOf(view));
        continue;
      }
      const row = conversationRowOf(view, { environmentId, epoch });
      conversations.push(row);
      threads.push(engineChatOf(view, row.state));
    }
    return { threads, conversations, ...(complete === false ? { incomplete: true as const } : {}) };
  }),
  engine: { protocol: Math.max(...MATE_ENGINE_PROTOCOLS) },
});

/**
 * The release `ask` once its card stands: a chat shows it when the run that asked, and what that
 * run started, is over (`asks.logic.ts`), and keeps it through the runs after. It stands since that
 * run's end. One `held` back waits for the chat's rest: a run woken by what it left goes on under
 * the same answer, and a run that waits on a question goes on once it is answered.
 */
const standingRelease = (
  ask: ReleaseAsk | undefined,
  stood: ReleaseAsk | undefined,
  held: boolean,
  state: ConversationRowState,
  view: ConversationView,
): ReleaseAsk | undefined => {
  if (ask === undefined || ask.id === stood?.id) return ask && stood;
  const run = view.activeRun ?? view.lastEnded;
  const ofRun = run !== null && run.startedAt !== null && Date.parse(ask.since) >= run.startedAt;
  if (!ofRun && !held) return ask;
  if (view.activeRun !== null || conversationAtWork(state)) return undefined;
  return run === null || run.endedAt === null ? ask : { ...ask, since: iso(run.endedAt) };
};

/**
 * The attention's reads over the engine: its conversations as one project's chats, each read
 * again when its record moves; its cards to send and the schedules it proposes from where they were last read, never whole again.
 */
export const engineAttentionReads = (
  engine: MateEngineService,
  mcp?: SubscriptionRef.SubscriptionRef<McpSetUpNow>,
) => {
  const proposing = new Map<ConversationId, ProposalCards>();
  const read = new Map<ConversationId, SendCards>();
  const proposed = new Map<ConversationId, ScheduleProposals>();
  const stood = new Map<ConversationId, ReleaseAsk>();
  const withheld = new Set<string>();
  const chatOf = (view: ConversationView): Effect.Effect<EngineChat> => {
    const chat = { ...engineChatOf(view), ...reposOf(view), ...refusedKeyOf(view) };
    // A crewmate speaks through the crew: its cards are not the person's chats'.
    if (view.archived || view.agent?.profile.kind === "crewmate") return Effect.succeed(chat);
    const id = view.conversationId;
    const held = read.get(id) ?? { cards: [], upTo: 0 };
    return Effect.gen(function* () {
      const { cards, release = held.release, upTo } = yield* engine.sendCards(id, held.upTo);
      const standing = standingRelease(
        release,
        stood.get(id),
        release !== undefined && withheld.has(release.id),
        chat.state,
        view,
      );
      if (release !== undefined && standing === undefined) withheld.add(release.id);
      else if (standing !== undefined)
        stood.set(
          id,
          // One held back stands from now: HQ rings for no old ask.
          withheld.delete(standing.id)
            ? { ...standing, since: iso(yield* Clock.currentTimeMillis) }
            : standing,
        );
      const listed = standing === undefined ? undefined : stood.get(id);
      const sends = [
        ...new Map([...held.cards, ...cards].map((card) => [card.id, card])).values(),
      ].slice(-MATE_ATTENTION_IDS_MAX);
      read.set(id, { cards: sends, ...(release === undefined ? {} : { release }), upTo });
      const proposals = yield* engine.scheduleAsks(id, proposed.get(id) ?? NO_PROPOSALS);
      proposed.set(id, proposals);
      const cardsNow = yield* engine.proposalCards(id, proposing.get(id));
      if (cardsNow !== undefined) proposing.set(id, cardsNow);
      const setUp = mcp === undefined ? undefined : yield* SubscriptionRef.get(mcp);
      return {
        ...chat,
        ...(sends.length === 0 ? {} : { sends }),
        ...(listed === undefined ? {} : { release: listed }),
        ...(proposals.open.length === 0 ? {} : { schedules: proposals.open }),
        ...(cardsNow === undefined
          ? {}
          : {
              proposals: [...cardsNow.cards.values()].flatMap(({ ask, server }) =>
                server !== undefined && (setUp?.servers.has(server) || setUp?.added.has(ask.id))
                  ? []
                  : [ask],
              ),
            }),
      };
    });
  };
  return {
    project: Effect.succeed(Option.some(ENGINE_PROJECT_ID)),
    threadsOf: (): Effect.Effect<ReadonlyArray<EngineChat>, ViewUnreadable | string> =>
      Effect.flatMap(engine.conversations, (list) =>
        list.complete === false
          ? Effect.fail("incomplete conversation list")
          : Effect.forEach(list.views, chatOf),
      ),
    thread: (id: ThreadId) =>
      Effect.flatMap(engine.conversation(ConversationId.make(id)), (view) =>
        view === undefined || view.archived
          ? Effect.succeed(Option.none<EngineChat>())
          : Effect.map(chatOf(view), Option.some),
      ),
    domainEvents: Stream.map(
      mcp === undefined
        ? engine.changes
        : Stream.merge(
            engine.changes,
            Stream.flatMap(SubscriptionRef.changes(mcp), () =>
              Stream.fromIterable(
                [...proposing].flatMap(([id, held]) =>
                  [...held.cards.values()].some(({ server }) => server !== undefined) ? [id] : [],
                ),
              ),
            ),
          ),
      (conversation) => ({
        aggregateKind: "thread" as const,
        aggregateId: ThreadId.make(conversation),
      }),
    ),
  };
};
