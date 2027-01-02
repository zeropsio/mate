/**
 * The overview a Mate sends up its link to HQ (`@t3tools/shared/mateLink`, step A): what every
 * surface that draws this Mate without opening it reads: the person's conversation rows with the
 * name of the Mate's own, its logins and its crew, and who it is.
 *
 * The caller supplies the engine snapshot, agent-auth snapshot and crew snapshot. What only HQ's
 * operator reads goes beside it, as the operator value ({@link mateOperatorOf}).
 *
 * @module zeropsHqOverview
 */
import {
  crewNeedKind,
  type ConversationRow,
  type CrewAttention,
  type CrewSnapshot,
  type Crewmate,
  type ThreadLiveCall,
  type ThreadLiveStep,
  type ZeropsAgentAuthSnapshot,
  type ZeropsLoginState,
  type ZeropsUserId,
} from "@t3tools/contracts";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import { crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { rowKind } from "@t3tools/shared/conversationKind";
import {
  type CrewDigestWait,
  MATE_CONNECTIONS_ROWS_MAX,
  MATE_CREW_BOUNDS,
  linkFrameBytes,
  type LoginDigest,
  MATE_LINK_FRAME_MAX,
  MATE_LINK_TEXT_MAX,
  MATE_LIVE_STEP_BOUNDS,
  MATE_LOGINS_MAX,
  MATE_OVERVIEW_CONVERSATIONS_MAX,
  MATE_STAND_UP_FAILED_MAX,
  MATE_TITLE_MAX,
  type MateOperator,
  type MateOverview,
  type MateThreadKind,
  type OverviewConversations,
  type OverviewConnections,
  type OverviewCrew,
  type OverviewIdentity,
  type OverviewLogins,
  type OverviewStandUp,
} from "@t3tools/shared/mateLink";
import * as DateTime from "effect/DateTime";
import { maskSecrets } from "@t3tools/shared/messagePreview";
import { classifyZeropsAgentAuth } from "@t3tools/shared/zeropsAgentAuth";
import { resolvePrimaryConversation } from "@t3tools/shared/primaryConversation";

import type { EngineChat } from "../engineOverview.ts";
import { extraLoginAgent } from "../zeropsLoginIds.ts";
import type { ZcpStatus } from "../ZeropsZcpStatus.ts";
import type { ConnectionCounts } from "../ZeropsConnections.ts";

export interface MateOverviewInput {
  readonly identity: OverviewIdentity;
  /** The project's chats, with the engine state each shell carries. */
  readonly threads: ReadonlyArray<EngineChat>;
  /** The person's conversation rows from the same engine snapshot as the threads. */
  readonly conversations: ReadonlyArray<ConversationRow>;
  /** The agent-auth snapshot the client reads, combined (`combineAgentAuth`). */
  readonly auth: ZeropsAgentAuthSnapshot;
  /** Display history from the server, separate from current credential authority. */
  readonly lastSigners?: Readonly<Record<string, ZeropsUserId>>;
  /** When each last signer signed their login in, where the server watched it (`signedAt`). */
  readonly signedAt?: Readonly<Record<string, string>>;
  /** The crew engine's snapshot of the crew it shows (`shownCrewOf`: at work, else the first that stands); none before its first. */
  readonly crew: CrewSnapshot | undefined;
  /** Every crew's latest snapshot, in the order they were made; none from an engine without them. */
  readonly crews?: ReadonlyArray<CrewSnapshot>;
}

export interface MateOperatorInput {
  readonly update: MateOperator["update"];
  readonly connections?: ConnectionCounts;
  /** zcp's status, or null when the named file could not be read; none off Zerops. */
  readonly zcpStatus?: ZcpStatus | null;
}

/** What only HQ's operator reads of the Mate. */
export const mateOperatorOf = (input: MateOperatorInput): MateOperator => ({
  update: input.update,
  ...(input.zcpStatus === undefined ? {} : { standUp: standUpOf(input.zcpStatus) }),
  ...(input.connections === undefined ? {} : { connections: connectionsOf(input.connections) }),
});

/** The registry's open roles and refusals as bounded, stable rows, without identities. */
function connectionsOf(counts: ConnectionCounts): OverviewConnections {
  const roles = new Map<string, number>();
  for (const role of counts.roles) roles.set(role, (roles.get(role) ?? 0) + 1);
  return {
    open: Array.from(roles, ([role, count]) => ({ role, count }))
      .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0))
      .slice(0, MATE_CONNECTIONS_ROWS_MAX),
    refused: counts.refused
      .filter((row) => row.count > 0)
      .map(({ code, count, lastAtMs }) => ({
        code,
        count,
        lastAt: DateTime.formatIso(DateTime.makeUnsafe(lastAtMs)),
      }))
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
      .slice(0, MATE_CONNECTIONS_ROWS_MAX),
  };
}

/**
 * `text` cut to `max` characters, the last of them an ellipsis where it was longer; never through
 * a character of two units, half of which HQ's database refuses with the whole frame.
 */
const cut = (text: string, max: number): string =>
  text.length <= max
    ? text
    : `${text
        .slice(0, max - 1)
        .replace(/[\uD800-\uDBFF]$/, "")
        .trimEnd()}…`;

/**
 * A text as the overview carries it: its credentials masked — it sits in HQ's database and its
 * backups — trimmed and cut to `max`; none where nothing is left.
 */
function textOf(value: string | null | undefined, max = MATE_LINK_TEXT_MAX): string | null {
  const text = maskSecrets(value ?? "").trim();
  return text.length === 0 ? null : cut(text, max);
}

/** A thread's title, which the contract never lets be empty. */
const titleOf = (title: string): string => textOf(title, MATE_TITLE_MAX) ?? "…";

/** A call of a running turn, each of its words cut to what a row shows (`MATE_LIVE_STEP_BOUNDS`). */
function liveCallOf(call: ThreadLiveCall): ThreadLiveCall {
  const detail = textOf(call.detail);
  const toolName = textOf(call.toolName);
  const command = textOf(call.command, MATE_LIVE_STEP_BOUNDS.command);
  const imagePath = textOf(call.imagePath);
  const files = (call.files ?? [])
    .flatMap((file) => textOf(file) ?? [])
    .slice(0, MATE_LIVE_STEP_BOUNDS.files);
  return {
    id: call.id,
    activityKind: call.activityKind,
    itemType: call.itemType,
    title: textOf(call.title) ?? "…",
    ...(detail === null ? {} : { detail }),
    ...(toolName === null ? {} : { toolName }),
    ...(command === null ? {} : { command }),
    ...(call.input === undefined
      ? {}
      : {
          input: Object.fromEntries(
            Object.entries(call.input)
              .slice(0, MATE_LIVE_STEP_BOUNDS.inputs)
              .map(([key, value]) => [key, cut(maskSecrets(value), MATE_LIVE_STEP_BOUNDS.input)]),
          ),
        }),
    ...(imagePath === null ? {} : { imagePath }),
    ...(call.files === undefined ? {} : { files }),
    startedAt: call.startedAt,
  };
}

/** What the running turn is on, its newest calls kept (`MATE_LIVE_STEP_BOUNDS`). */
function liveStepOf(step: ThreadLiveStep): ThreadLiveStep {
  if (step.kind !== "calls") return step;
  return {
    kind: "calls",
    since: step.since,
    calls: step.calls.slice(-MATE_LIVE_STEP_BOUNDS.calls).map(liveCallOf),
  };
}

/**
 * A crewmate's chat's kind on its face: a failed turn rests there, since the crew says what it means
 * for its task — a row of its own, with its press — and is no question for the person to answer.
 */
function crewmateKindOf(chat: EngineChat): MateThreadKind {
  const kind = rowKind(chat.state);
  return kind === "failed" ? "idle" : kind;
}

/** A row's free text as the overview carries it: masked, cut; its words as they were else. */
const rowText = (value: string): string => cut(maskSecrets(value).trim(), MATE_LINK_TEXT_MAX);

/**
 * zcp's own stand-up, including pooled failures before other services. Idle is sent as it stands:
 * it ends a failure HQ still keeps, which a null would not.
 */
function standUpOf(status: ZcpStatus | null): OverviewStandUp | null {
  const standup = status?.standup;
  if (standup?.state === "idle") return { state: "idle", at: "", failed: [], omitted: 0 };
  if (standup?.state !== "running" && standup?.state !== "done" && standup?.state !== "failed") {
    return null;
  }
  const at = standup.state === "running" ? standup.callStartedAt : standup.endedAt;
  const error = textOf(standup.error);
  if (standup.state === "done") {
    return {
      state: standup.state,
      at,
      failed: [],
      omitted: 0,
      ...(error === null ? {} : { error }),
    };
  }
  const failures = [
    ...(standup.verdict?.rows ?? [])
      .filter((row) => row.state === "failed")
      .map((row) => ({
        hostname: rowText(row.hostname),
        step: row.kind,
        ...(row.class === undefined ? {} : { class: row.class }),
        cause: rowText(row.cause),
      })),
    ...standup.services
      .filter((service) => service.state === "failed")
      .map((service) => ({
        hostname: rowText(service.hostname),
        step: service.step,
        cause: rowText(service.error),
      })),
  ];
  return {
    state: standup.state,
    at,
    failed: failures.slice(0, MATE_STAND_UP_FAILED_MAX),
    omitted: Math.max(0, failures.length - MATE_STAND_UP_FAILED_MAX),
    ...(error === null ? {} : { error }),
  };
}

/** A row with every text it carries masked and cut: its step, its wait's words, its error, its run's end. */
function linkRowOf(row: ConversationRow, max = MATE_LINK_TEXT_MAX): ConversationRow {
  const short = (value: string) => cut(rowText(value), max);
  const { state, stands } = row;
  const end = row.latestRun?.end ?? null;
  return {
    ...row,
    ...(row.liveStep === undefined ? {} : { liveStep: liveStepOf(row.liveStep) }),
    subject: textOf(row.subject, max),
    snippet: textOf(row.snippet, max),
    ...(stands
      ? {
          stands: {
            ...stands,
            says: {
              ...stands.says,
              label: rowText(stands.says.label),
              line: short(stands.says.line),
            },
            may: stands.may.filter(({ act }) => act !== "withdraw" && act !== "take-back"),
          },
        }
      : {}),
    state:
      state.kind === "failed"
        ? { ...state, errorLine: short(state.errorLine) }
        : state.kind === "waiting" && state.words !== null
          ? { ...state, words: short(state.words) }
          : state.kind === "working" && state.work
            ? {
                ...state,
                work: {
                  ...state.work,
                  items: state.work.items.map((item) => ({
                    ...item,
                    title: textOf(item.title, max),
                  })),
                },
              }
            : state,
    latestRun:
      row.latestRun === null || end === null
        ? row.latestRun
        : {
            ...row.latestRun,
            end: Object.fromEntries(
              Object.entries(end).map(([key, value]) => [
                key,
                key !== "kind" && typeof value === "string" ? short(value) : value,
              ]),
            ) as typeof end,
          },
  };
}

const waitingRow = (row: ConversationRow) =>
  row.state.kind === "waiting" ||
  row.stands?.says.word === "approval" ||
  row.stands?.says.word === "question" ||
  row.stands?.says.word === "ask";
const restingRow = (row: ConversationRow) =>
  row.state.kind === "idle" && !waitingRow(row) && !row.stands?.runsOn;

/**
 * The rows an overview carries, as its chats: every one that is not idle, then the newest, up to
 * {@link MATE_OVERVIEW_CONVERSATIONS_MAX}.
 */
function conversationsOf(
  rows: ReadonlyArray<ConversationRow>,
  primary: string | undefined,
): OverviewConversations {
  const newest = (left: ConversationRow, right: ConversationRow) => right.at - left.at;
  const ranked = [
    ...rows.filter(waitingRow).toSorted(newest),
    ...rows.filter((row) => !waitingRow(row) && !restingRow(row)).toSorted(newest),
    ...rows.filter(restingRow).toSorted(newest),
  ];
  const selected = ranked.slice(0, MATE_OVERVIEW_CONVERSATIONS_MAX);
  const main = rows.find((row) => row.conversationId === primary);
  if (main && !selected.includes(main)) {
    const index = selected.findLastIndex((row) => !waitingRow(row));
    selected[index < 0 ? selected.length - 1 : index] = main;
  }
  const kept = new Set(selected);
  return [
    ...rows.filter((row) => !restingRow(row)).toSorted(newest),
    ...rows.filter(restingRow).toSorted(newest),
  ]
    .filter((row) => kept.has(row))
    .map((row) => linkRowOf(row));
}

/** The crew's own record asks the person to land this finished piece (`ready-to-land`). */
const personLandsPiece = (crew: CrewSnapshot, taskId: string): boolean =>
  crew.attention.some((row) => row.kind === "ready-to-land" && row.taskId === taskId);

/**
 * The key a login's signer goes by (`zeropsLoginIds.ts`): the agent id for an agent's own login,
 * the login's id for any other.
 */
const loginKeyOf = (login: {
  readonly id: string;
  readonly agent?: string | undefined;
}): string | null => (extraLoginAgent(login.id) === undefined ? (login.agent ?? null) : login.id);

const SEAT_ORDER: Record<Crewmate["kind"], number> = { lead: 0, writer: 1, reader: 2 };

/** A crew's crewmates in seat order (lead, builders, reviewers), as the one mark of crews draws them. */
const inSeatOrder = (crewmates: ReadonlyArray<Crewmate>): ReadonlyArray<Crewmate> =>
  crewmates.toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind]);

/**
 * Each crew whose run is on (running, paused or finishing) in a Draft, or whose start is under way
 * in one (`starting`) or waits up next behind another crew's turn (`upNext`), with that Draft: the
 * run's next landing changes it, so a reader without the crew's feed knows it is not done (the
 * client's `crewsInDrafts`, `client-runtime/zerops/crew/crewWork.ts`).
 */
const runsInDrafts = (crews: ReadonlyArray<CrewSnapshot>) =>
  crews.flatMap((frame) => {
    const { crewId, crew, starting, upNext } = frame;
    const draft =
      starting?.draft?.number ?? upNext?.draft?.number ?? crewRunRead(frame).active?.draft?.number;
    if (crew === null || draft === undefined) return [];
    return [{ crew: crewId, name: titleOf(crew.name), draft }];
  });

/** A crew holds the Mate's turn: its run is on or finishing, or its start is under way. */
const atWork = (frame: CrewSnapshot): boolean => crewRunRead(frame).open;

/**
 * Each crew with a pulse (its run on, starting or up next), the one at work first, then in the
 * order they were made: what the menu, the overview and another Mate's conversation say of it.
 */
const crewPulses = (crews: ReadonlyArray<CrewSnapshot>) =>
  [...crews.filter(atWork), ...crews.filter((of) => !atWork(of))]
    .flatMap(({ crewId, crew, pulse, progress }) =>
      crew === null || pulse === undefined
        ? []
        : [
            {
              crew: crewId,
              name: titleOf(crew.name),
              pulse,
              ...(progress === undefined ? {} : { progress }),
            },
          ],
    )
    .slice(0, MATE_CREW_BOUNDS.runs);

/** The newest finished message of any crew's crewmates, with whose name, masked and cut. */
const newestSaid = (crews: ReadonlyArray<CrewSnapshot>) => {
  const newest = crews
    .flatMap(({ said, crewmates }) => {
      const name = crewmates.find((mate) => mate.handle === said?.handle)?.displayName;
      const words = textOf(said?.words);
      return said === undefined || name === undefined || words === null
        ? []
        : [{ ...said, name, words }];
    })
    .reduce<{
      readonly handle: string;
      readonly at: string;
      readonly name: string;
      readonly words: string;
    } | null>(
      (first, said) =>
        first === null || Date.parse(said.at) > Date.parse(first.at) ? said : first,
      null,
    );
  return newest === null ? {} : { said: newest };
};

/** A crew beside how its rows and pieces are keyed: another crew's than the one shown carry its id. */
interface CrewWaiting {
  readonly of: CrewSnapshot;
  readonly key: (id: string) => string;
}

/** The work a row waits on, by its title: its piece, or for the lead's plan the crew's task. */
const waitTitleOf = (of: CrewSnapshot, row: CrewAttention): string | null =>
  textOf(
    row.taskId !== null
      ? of.board.tasks.find((task) => task.id === row.taskId)?.title
      : row.kind === "plan"
        ? of.crew?.briefTitle
        : undefined,
    MATE_TITLE_MAX,
  );

/** The conversations that ask their person: a stopped one speaks through its crew (`crewmateKindOf`). */
const CHAT_ASKS: ReadonlySet<MateThreadKind> = new Set(["approval", "input", "planReady"]);

/**
 * A handle seated in two crews has a conversation in each, so each crew's rows and running turns
 * speak for that crew's conversations alone.
 * A finished piece leaves its builder free to ask about another piece.
 */
function crewWaitsOf(
  waiting: ReadonlyArray<CrewWaiting>,
  byId: ReadonlyMap<string, EngineChat>,
): ReadonlyArray<CrewDigestWait> {
  const waits = waiting.flatMap(({ of, key }) => {
    const { pulse, crewmates } = of;
    const settled = new Set<string>(
      pulse === undefined || pulse.kind === "unknown" ? [] : pulse.who,
    );
    const lead = crewmates.find((mate) => mate.kind === "lead") ?? crewmates[0];
    const rows = of.attention.map((row): CrewDigestWait => {
      const title = waitTitleOf(of, row);
      const piece = row.kind === "ready-to-land" ? row.taskId : null;
      const member = crewmates.find((mate) => mate.handle === row.handle);
      const handle = member?.handle ?? lead?.handle ?? null;
      if (piece === null && handle !== null) settled.add(handle);
      const login = piece === null || member === undefined ? null : loginKeyOf(member.login);
      return {
        id: key(row.id),
        crew: of.crewId,
        kind: crewNeedKind(row),
        handle,
        since: row.at,
        ...(piece === null ? {} : { task: key(piece) }),
        ...(title === null ? {} : { title }),
        ...(row.host === null ? {} : { host: row.host }),
        ...(login === null ? {} : { login }),
      };
    });
    const chats = inSeatOrder(crewmates).flatMap(
      ({ handle, currentThreadId }): ReadonlyArray<CrewDigestWait> => {
        const chat = currentThreadId === null ? undefined : byId.get(currentThreadId);
        if (chat === undefined || settled.has(handle) || !CHAT_ASKS.has(crewmateKindOf(chat)))
          return [];
        const since = chat.shell.updatedAt;
        return [{ id: key(handle), crew: of.crewId, kind: "chat", handle, since }];
      },
    );
    return [...rows, ...chats];
  });
  return waits.slice(0, MATE_CREW_BOUNDS.waits);
}

/**
 * The menu shows the selected crew first, followed by the other crews' remaining seats.
 * Older clients read the first eight attention rows and finished pieces from separate lists.
 */
function crewOf(
  crew: CrewSnapshot | undefined,
  crews: ReadonlyArray<CrewSnapshot>,
  threads: ReadonlyArray<EngineChat>,
): OverviewCrew {
  if (crew === undefined) return { status: "off" };
  if (crew.status !== "applied") return { status: crew.status };
  const byId = new Map(threads.map((chat) => [chat.shell.id, chat]));
  const seated = new Set(crew.crewmates.map((mate) => mate.handle));
  const others = new Map<string, Crewmate>();
  for (const other of crews) {
    if (other.crewId === crew.crewId || other.status !== "applied") continue;
    for (const mate of inSeatOrder(other.crewmates)) {
      if (!seated.has(mate.handle) && !others.has(mate.handle)) others.set(mate.handle, mate);
    }
  }
  // Each crew's rows and pieces; ids repeat across crews, so another crew's carry its crew's id.
  const waiting = [crew, ...crews.filter((other) => other.crewId !== crew.crewId)]
    .filter((of) => of.status === "applied")
    .map((of): CrewWaiting => ({
      of,
      key: (id: string) => (of.crewId === crew.crewId ? id : `${of.crewId}/${id}`),
    }));
  const runs = runsInDrafts(waiting.map(({ of }) => of)).slice(0, MATE_CREW_BOUNDS.runs);
  // Every crew in the order they were made; an engine without them has only the one it shows.
  const made = (crews.length === 0 ? [crew] : crews).filter((of) => of.status === "applied");
  const pulses = crewPulses(made);
  const waits = crewWaitsOf(waiting, byId);
  return {
    status: "applied",
    crewmates: inSeatOrder(crew.crewmates)
      .slice(0, MATE_CREW_BOUNDS.crewmates)
      .map((mate) => {
        const chat = mate.currentThreadId === null ? undefined : byId.get(mate.currentThreadId);
        const turnId = chat?.shell.latestTurn?.turnId;
        return {
          handle: mate.handle,
          displayName: mate.displayName,
          tint: mate.tint,
          lead: mate.kind === "lead",
          threadId: mate.currentThreadId,
          threadKind: chat === undefined ? null : crewmateKindOf(chat),
          loginKey: loginKeyOf(mate.login),
          ...(turnId === undefined ? {} : { turnId }),
        };
      }),
    // What waits on the person in every crew, the crew it sends first: a crew not at work still
    // asks (a stopped run's piece left with its builder), as its card on the Crew tab says.
    attention: waiting
      .flatMap(({ of, key }) =>
        of.attention.map((row) => {
          const title = waitTitleOf(of, row);
          return {
            id: key(row.id),
            kind: crewNeedKind(row),
            handle: row.handle,
            ...(title === null ? {} : { title }),
            crew: of.crewId,
            ...(row.host === null ? {} : { host: row.host }),
          };
        }),
      )
      .slice(0, MATE_CREW_BOUNDS.attention),
    // A finished piece waits on the person only where its crew's own record says so: a run that
    // lands it itself asks nobody, whatever another crew's run does.
    readyTasks: waiting
      .flatMap(({ of, key }) =>
        of.board.tasks
          .filter((task) => crewPieceRead(task).stage === "ready" && personLandsPiece(of, task.id))
          .map((task) => {
            const title = textOf(task.title, MATE_TITLE_MAX);
            return { id: key(task.id), owner: task.owner, ...(title === null ? {} : { title }) };
          }),
      )
      .slice(0, MATE_CREW_BOUNDS.readyTasks),
    waits,
    // The web reads each piece's own answer instead.
    personLands: crewRunRead(crew).landing === "person",
    ...(runs.length === 0 ? {} : { runs }),
    ...(pulses.length === 0 ? {} : { crews: pulses }),
    ...newestSaid(made),
    ...(others.size === 0
      ? {}
      : {
          others: [...others.values()].slice(0, MATE_CREW_BOUNDS.crewmates).map((mate) => ({
            handle: mate.handle,
            displayName: mate.displayName,
            tint: mate.tint,
            lead: mate.kind === "lead",
          })),
        }),
  };
}

/**
 * Whether a login beyond the agents' own holds a credential, by its state — the client's
 * `AGENT_ROW_FOR_STATE` (`client-runtime/zerops/logins.ts`), which reads it as an agent row.
 */
const LOGIN_PRESENT: Readonly<Record<ZeropsLoginState, boolean>> = {
  authorized: true,
  registering: true,
  "needs-reauth": true,
  reconnect: false,
  "not-authorized": false,
};

/**
 * A login's last recorded sign-in as HQ reads it: who, and when where the server watched it
 * (`lastSignedInAt`, a new one moves the Mate's owner in HQ); nothing without the store.
 */
function lastSignInOf(
  key: string,
  lastSigners: Readonly<Record<string, ZeropsUserId>> | undefined,
  signedAt: Readonly<Record<string, string>> | undefined,
): Pick<LoginDigest, "lastSignedInBy" | "lastSignedInAt"> {
  if (lastSigners === undefined) return {};
  const at = signedAt?.[key];
  return {
    lastSignedInBy: lastSigners[key] ?? null,
    ...(at === undefined ? {} : { lastSignedInAt: at }),
  };
}

/**
 * Whose each login is, what its lock reads and whether it can run a turn, by the key its signer goes by: the agents' own
 * rows first, then every other login, {@link MATE_LOGINS_MAX} at most.
 */
function loginsOf(
  auth: ZeropsAgentAuthSnapshot,
  lastSigners?: Readonly<Record<string, ZeropsUserId>>,
  signedAt?: Readonly<Record<string, string>>,
): OverviewLogins {
  const agents = auth.agents.map(
    (agent) =>
      [
        agent.agentId,
        {
          signedInBy: agent.authorizedBy?.subject ?? null,
          ...lastSignInOf(agent.agentId, lastSigners, signedAt),
          present: agent.credPresent,
          token: agent.flagToken,
          state: classifyZeropsAgentAuth(agent).kind,
        },
      ] as const,
  );
  const others = (auth.logins ?? [])
    .filter((login) => !login.default)
    .map(
      (login) =>
        [
          login.id,
          {
            signedInBy: login.signedInBy ?? null,
            ...lastSignInOf(login.id, lastSigners, signedAt),
            present: LOGIN_PRESENT[login.state],
            token: login.token,
            state: login.state,
          },
        ] as const,
    );
  return Object.fromEntries([...agents, ...others].slice(0, MATE_LOGINS_MAX));
}

/** A partial update with every section costs one more byte than a full frame. */
export const wholeFrameBytes = (overview: MateOverview): number =>
  linkFrameBytes(
    JSON.stringify({
      type: "values",
      overview: { full: false, sections: overview, version: Number.MAX_SAFE_INTEGER },
    }),
  );

/** A row without the step its run is on. */
function unstepped(row: ConversationRow): ConversationRow {
  const { liveStep: _liveStep, ...rest } = row;
  return rest;
}

/**
 * The overview within `maxBytes` sent whole: the steps of every row but the main conversation's go
 * first, then long words, then resting rows, the oldest first. The main conversation's row, the rows
 * that are not idle and the crew stay.
 */
function fitted(
  {
    conversations,
    ...overview
  }: MateOverview & {
    readonly conversations: OverviewConversations;
  },
  maxBytes: number,
): MateOverview {
  let rows = conversations;
  const sized = (): MateOverview => ({ ...overview, conversations: rows });
  const within = () => wholeFrameBytes(sized()) <= maxBytes;
  const other = (row: ConversationRow) => String(row.conversationId) !== overview.mainConversation;
  if (!within()) rows = rows.map((row) => (other(row) ? unstepped(row) : row));
  if (!within()) rows = rows.map((row) => linkRowOf(row, 40));
  const droppable = (row: ConversationRow) => restingRow(row) && other(row);
  for (let oldest = rows.findLastIndex(droppable); !within() && oldest >= 0;) {
    rows = rows.toSpliced(oldest, 1);
    oldest = rows.findLastIndex(droppable);
  }
  if (!within())
    rows = rows.map((row) => {
      const { stands: _stands, ...unstood } = unstepped(row);
      return unstood;
    });
  if (!within()) rows = rows.map((row) => linkRowOf(row, 8));
  // Keep the primary and waiting rows longest if even the shortest rows exceed the link limit.
  while (wholeFrameBytes(sized()) > MATE_LINK_FRAME_MAX) {
    let index = rows.findLastIndex((row) => other(row) && !waitingRow(row));
    if (index < 0) index = rows.findLastIndex(other);
    if (index < 0) break;
    rows = rows.toSpliced(index, 1);
  }
  return sized();
}

/** The Mate's overview, within `maxBytes` (the link's frame bound) when it is sent whole. */
export function mateOverviewOf(
  input: MateOverviewInput,
  maxBytes: number = MATE_LINK_FRAME_MAX,
): MateOverview {
  const { primary } = resolvePrimaryConversation(input.threads.map(({ shell }) => shell));
  return fitted(
    {
      identity: input.identity,
      logins: loginsOf(input.auth, input.lastSigners, input.signedAt),
      crew: crewOf(input.crew, input.crews ?? [], input.threads),
      mainConversation: primary?.id ?? null,
      conversations: conversationsOf(input.conversations, primary?.id),
    },
    maxBytes,
  );
}
