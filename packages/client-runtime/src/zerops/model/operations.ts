/**
 * `reduceZeropsOperations` — one object per thing done to the project, folded
 * from calls instead of activities. Per-call kinds key `op:<callId>`;
 * bootstrap sessions key `bootstrap:<founderCallId>` — a fixed identity
 * (§2.1 principle 1), never re-keyed once a session id decodes. See
 * `mate-session-model-2026-09-05.md` §2.3 R4-R9 and
 * `C-client-domain.md` §1.5 — except R8 and R9: a same-turn retry is never
 * folded into the card it retries, it is a card of its own, so no row leaves
 * the timeline and no older card is rewritten; and no card is numbered.
 *
 * Pure and deterministic: same calls and context in, same operations out.
 */
import {
  classifyZeropsCall,
  isBootstrapGuideAnswer,
  isBootstrapRouteMenuStart,
  isBootstrapSessionCall,
  isBootstrapStartWithRoute,
  isEnvironmentSecretAsk,
} from "./classify.ts";
import { compareAnchors } from "./order.ts";
import {
  draftsLeftByTurn,
  draftHandoversByTurn,
  handoverForRefusal,
  refusedChangeOfCall,
} from "./handedChange.ts";
import { operationClosing, operationStatusWord } from "../operations/phrases.ts";
import { type HandedBack, readHandedBack, withWaitAnswers } from "./handedBack.ts";
import { ORG_TOOL_PREFIX, readZeropsProposal } from "./proposal.ts";
import type {
  ZeropsCall,
  ZeropsOperation,
  ZeropsOperationKind,
  ZeropsOperationPhase,
  ZeropsTimelineEntry,
} from "./types.ts";

import {
  type BootstrapMember,
  bootstrapDecodedPlanTargetHostnames,
  bootstrapEndsIn,
  bootstrapLatestPlanCard,
  bootstrapPlanIsTerminal,
  bootstrapPlanTargetsDocument,
  bootstrapStoodStages,
  buildBootstrapFields,
} from "./builders/bootstrap.ts";
import { buildBrowserFields } from "./builders/browser.ts";
import { buildDeployFields, deployLinks } from "./builders/deploy.ts";
import { buildDevServerFields } from "./builders/devServer.ts";
import { buildErrorFields } from "./builders/errorKind.ts";
import { buildImportFields, readImport } from "./builders/importCard.ts";
import { buildMountFields } from "./builders/mount.ts";
import {
  buildDiscoverFields,
  buildEventsFields,
  buildLogsFields,
  buildProcessFields,
} from "./builders/readTools.ts";
import {
  type BuiltCardFields,
  UNREPORTED_STEP_STATUS,
  buildStep,
  decodeCall,
  type OperationBuildContext,
  phaseFor,
  readInputString,
} from "./builders/shared.ts";
import { buildProposalFields } from "./builders/proposal.ts";
import { buildSimpleFields } from "./builders/simple.ts";
import { buildStandupFields } from "./builders/standup.ts";
import { buildSubdomainFields } from "./builders/subdomain.ts";
import { buildVerifyFields } from "./builders/verify.ts";

const CARD_TOOL_KINDS: Readonly<Record<string, ZeropsOperationKind>> = {
  zerops_deploy: "deploy",
  zerops_deploy_batch: "deploy",
  zerops_import: "import",
  zerops_verify: "verify",
  zerops_subdomain: "subdomain",
  zerops_delete: "delete",
  zerops_scale: "scale",
  zerops_manage: "manage",
  zerops_env: "env",
  zerops_dev_server: "devServer",
  zerops_browser: "browser",
  zerops_logs: "logs",
  zerops_events: "events",
  zerops_process: "process",
  zerops_discover: "discover",
  zerops_standup: "standup",
};

/**
 * The read tools whose results only an opened card draws: how the agent looked, never what the
 * run left — a closed card counts them on its worked line, from its run's summary.
 */
const OPENED_CARD_TOOLS: ReadonlySet<string> = new Set([
  "zerops_logs",
  "zerops_events",
  "zerops_discover",
]);

/**
 * The tools whose results a settled run's closed card draws from (`engine.readRun`'s `tools`, a
 * trailing `*` naming every tool it begins): every tool a card is built from but the reads an
 * opened card alone draws; the workflow and mount calls a bootstrap or a mount folds; the page
 * the Mate publishes; and the tools that answer proposals — the Chief's organization tools and
 * the propose tools. A tool given a card here is read by a closed card unless named a read above.
 */
export const CLOSED_CARD_RESULT_TOOLS: ReadonlyArray<string> = [
  ...Object.keys(CARD_TOOL_KINDS).filter((tool) => !OPENED_CARD_TOOLS.has(tool)),
  "zerops_workflow",
  "zerops_mount",
  "zerops_publish_page",
  // A message sent to another Mate: its row names whom, and the conversation waits for the answer.
  "zerops_message_mate",
  `${ORG_TOOL_PREFIX}*`,
  "zerops_propose_*",
];

/** Whether a closed card reads a tool's result: `CLOSED_CARD_RESULT_TOOLS` names it. */
export function closedCardReadsResultOf(toolName: string): boolean {
  return CLOSED_CARD_RESULT_TOOLS.some((named) =>
    named.endsWith("*") ? toolName.startsWith(named.slice(0, -1)) : toolName === named,
  );
}

/**
 * The read tools' kinds: a read is how the agent looked, not an outcome, so
 * its card folds with the turn's work once the turn settles.
 */
const READ_KINDS: ReadonlySet<ZeropsOperationKind> = new Set([
  "logs",
  "events",
  "process",
  "discover",
]);

export function isReadOperationKind(kind: ZeropsOperationKind): boolean {
  return READ_KINDS.has(kind);
}

/**
 * The operation kind a "card"-classified call becomes — independent of
 * success/failure, but NOT independent of tool-specific shape: a call whose
 * successful form would be hidden or generic only ever reaches this function
 * by failing, and stays kind `error` even then. Mirrors `classifyZeropsCall`'s
 * own bootstrap/mount predicates exactly, so the two never disagree.
 */
function determineKind(call: ZeropsCall): ZeropsOperationKind {
  const fixed = CARD_TOOL_KINDS[call.toolName];
  if (fixed !== undefined) {
    return fixed;
  }
  if (call.toolName === "zerops_mount") {
    return readInputString(call.input, "action") === "status" ? "error" : "mount";
  }
  if (call.toolName === "zerops_workflow" && isBootstrapSessionCall(call.input, call.resultText)) {
    return "bootstrap";
  }
  if (isEnvironmentSecretAsk(call.toolName, call.input)) {
    return "env";
  }
  if (readZeropsProposal(call.toolName, call.resultText) !== undefined) {
    return "proposal";
  }
  return "error";
}

/**
 * A failed hand-over of a Draft that a later hand-over of the same Draft in its turn settled: the act
 * reads as its outcome once, that hand-over, so the failed attempt is no row and no notice.
 */
function handoverTakenLater(
  { kind, call }: StandaloneCall,
  handovers: ReturnType<typeof draftHandoversByTurn>,
): boolean {
  const refused = kind === "error" ? refusedChangeOfCall(call) : undefined;
  if (refused === undefined) return false;
  const handed = handoverForRefusal(call, handovers);
  // An open that failed before there was a Draft names none: the Draft open since is its outcome.
  const settledBy =
    call.input.action === "open-change" && refused?.work === undefined
      ? handed?.latest
      : handed?.taken;
  return settledBy !== undefined && compareAnchors(anchorOf(call), anchorOf(settledBy)) < 0;
}

/** A failed handover nothing later in its turn took needs its notice. */
function changeRefusedOf(
  kind: ZeropsOperationKind,
  call: ZeropsCall,
  handovers: ReturnType<typeof draftHandoversByTurn>,
): Pick<ZeropsOperation, "changeRefused"> {
  if (kind !== "error") return {};
  const refused = refusedChangeOfCall(call);
  // With nothing to say, it is the failed call it was.
  if (refused == null) return {};
  const handed = handoverForRefusal(call, handovers);
  // zcp's failure names no Draft; the one its turn handed over is the Draft it was about, so the
  // notice ends with that Draft, merged or dropped.
  const work =
    refused.work ??
    (handed === undefined
      ? undefined
      : { number: handed.change.number, appId: handed.change.appId });
  return { changeRefused: work === undefined ? refused : { ...refused, work } };
}

/** The operations and the plain calls among them, as a conversation's timeline holds them. */
export function zeropsTimelineEntriesOf(
  operations: ReadonlyArray<ZeropsOperation>,
  genericCalls: ReadonlyArray<ZeropsCall>,
): ZeropsTimelineEntry[] {
  return [
    ...operations.map((operation): ZeropsTimelineEntry => ({
      kind: "operation",
      key: operation.key,
      anchorAt: operation.anchorAt,
      anchorActivityId: operation.anchorActivityId,
      operation,
    })),
    ...genericCalls.map((call): ZeropsTimelineEntry => ({
      kind: "generic-call",
      key: `op:${call.id}`,
      anchorAt: call.startedAt,
      anchorActivityId: call.anchorActivityId,
      call,
    })),
  ].sort(compareAnchors);
}

/**
 * A refusal no answer or hand-over names a Draft for is about the one Draft its turn left
 * (`draftsLeftByTurn`): one it pushed to, handed over, or an earlier refusal of the turn named;
 * never a setup change its group-recipe named.
 * zcp refusing a Draft it has just opened names it only in its words ("Draft #40 was not reported
 * ready"), and a retried call says it again without its number. A turn that left more than one
 * leaves it unnamed.
 */
function refusalsOnTheirTurnsDraft(
  operations: ReadonlyArray<ZeropsOperation>,
  genericCalls: ReadonlyArray<ZeropsCall>,
): ReadonlyArray<ZeropsOperation> {
  const unnamed = operations.some(
    ({ changeRefused }) => changeRefused != null && changeRefused.work === undefined,
  );
  if (!unnamed) return operations;
  const left = draftsLeftByTurn(zeropsTimelineEntriesOf(operations, genericCalls));
  return operations.map((operation) => {
    const refused = operation.changeRefused;
    if (refused == null || refused.work !== undefined || operation.turnId === null)
      return operation;
    const [only, ...more] = left.get(operation.turnId) ?? [];
    return only === undefined || more.length > 0
      ? operation
      : { ...operation, changeRefused: { ...refused, work: { number: only } } };
  });
}

function anchorOf(call: ZeropsCall): { anchorAt: string; anchorActivityId: string } {
  return { anchorAt: call.startedAt, anchorActivityId: call.anchorActivityId };
}

// --- standalone (per-call) operations ----------------------------------------

interface StandaloneCall {
  readonly kind: Exclude<ZeropsOperationKind, "bootstrap">;
  readonly call: ZeropsCall;
  /** `standup` only: the stand-up calls before it, which say which half it deploys. */
  readonly earlier?: ReadonlyArray<ZeropsCall>;
}

const BUILDER_BY_KIND: Readonly<
  Record<
    Exclude<ZeropsOperationKind, "bootstrap" | "delete" | "scale" | "manage" | "env" | "standup">,
    (call: ZeropsCall, context: OperationBuildContext) => BuiltCardFields
  >
> = {
  deploy: buildDeployFields,
  verify: buildVerifyFields,
  import: buildImportFields,
  mount: buildMountFields,
  subdomain: buildSubdomainFields,
  devServer: buildDevServerFields,
  browser: buildBrowserFields,
  logs: buildLogsFields,
  events: buildEventsFields,
  process: buildProcessFields,
  discover: buildDiscoverFields,
  proposal: buildProposalFields,
  error: buildErrorFields,
};

function buildFieldsFor(
  { kind, call, earlier }: StandaloneCall,
  context: OperationBuildContext,
): BuiltCardFields {
  if (kind === "standup") {
    return buildStandupFields(call, context, earlier ?? []);
  }
  if (kind === "delete" || kind === "scale" || kind === "manage" || kind === "env") {
    return buildSimpleFields(kind, call, context);
  }
  return BUILDER_BY_KIND[kind](call, context);
}

/** A handed-back call's card, drawn from what it started: nothing it says can outrun that. */
function handedBackFields(
  standalone: StandaloneCall,
  handed: HandedBack,
  context: OperationBuildContext,
): BuiltCardFields {
  const { kind } = standalone;
  const drawn = buildFieldsFor({ ...standalone, call: handed.call }, context);
  const fields =
    handed.processIds === undefined ? drawn : { ...drawn, processIds: handed.processIds };
  return handed.uncertain === undefined
    ? fields
    : {
        ...fields,
        phaseOverride: "uncertain",
        statusWord: operationStatusWord(kind, "uncertain"),
        closing: operationClosing(kind, "uncertain", {}),
        links: deployLinks("uncertain", undefined, context.projectId),
        steps: fields.steps.map(({ id, label }) =>
          buildStep(id, label, UNREPORTED_STEP_STATUS.uncertain),
        ),
      };
}

function buildStandaloneOperation(
  standalone: StandaloneCall,
  context: OperationBuildContext,
  handovers: ReturnType<typeof draftHandoversByTurn>,
): ZeropsOperation {
  const { kind, call } = standalone;
  const handed = readHandedBack(call, context);
  const fields =
    handed === undefined
      ? buildFieldsFor(standalone, context)
      : handedBackFields(standalone, handed, context);
  const phase = fields.phaseOverride ?? phaseFor(handed?.call.status ?? call.status);
  // A handed-back call returned long before what it started ended: its return is no end.
  const endedAt =
    fields.restartReading?.process.finished ??
    (handed === undefined ? (call.settledAt ?? call.startedAt) : undefined);
  return {
    key: `op:${call.id}`,
    kind,
    phase,
    ...anchorOf(call),
    ...(phase !== "running" && endedAt !== undefined ? { settledAt: endedAt } : {}),
    ...(call.settledAt !== undefined ? { returnedAt: call.settledAt } : {}),
    ...(handed?.reportedAt === undefined ? {} : { reportedAt: handed.reportedAt }),
    ...(call.status === "inProgress" ? { openedAt: call.startedAt } : {}),
    ...(call.responseId !== undefined ? { responseId: call.responseId } : {}),
    turnId: call.turnId,
    subject: fields.subject,
    kicker: fields.kicker,
    voice: fields.voice,
    voiceSource: fields.voiceSource,
    statusWord: fields.statusWord,
    ...(fields.closing !== undefined ? { closing: fields.closing } : {}),
    ...changeRefusedOf(kind, call, handovers),
    steps: fields.steps,
    links: fields.links,
    callIds: [call.id],
    ...(kind === "standup" && call.standUpProgress !== undefined
      ? { standUpProgress: call.standUpProgress }
      : {}),
    ...(fields.target !== undefined ? { target: fields.target } : {}),
    ...(fields.batch !== undefined ? { batch: fields.batch } : {}),
    ...(fields.strategy !== undefined ? { strategy: fields.strategy } : {}),
    ...(fields.devServer === undefined ? {} : { devServer: fields.devServer }),
    ...(fields.refused !== undefined ? { refused: fields.refused } : {}),
    ...(fields.standIn !== undefined ? { standIn: fields.standIn } : {}),
    ...(fields.standupStop === undefined ? {} : { standupStop: fields.standupStop }),
    ...(fields.pullRequest !== undefined ? { pullRequest: fields.pullRequest } : {}),
    ...(fields.resultStatus !== undefined ? { resultStatus: fields.resultStatus } : {}),
    hasResult: fields.hasResult,
    ...(fields.version !== undefined ? { version: fields.version } : {}),
    ...(fields.processIds !== undefined ? { processIds: fields.processIds } : {}),
    ...(fields.restartReading === undefined ? {} : { restartReading: fields.restartReading }),
    ...(fields.appVersionIds !== undefined ? { appVersionIds: fields.appVersionIds } : {}),
    ...(fields.explanation !== undefined ? { explanation: fields.explanation } : {}),
    ...(fields.screenshot !== undefined ? { screenshot: fields.screenshot } : {}),
    ...(fields.browserSummary !== undefined ? { browserSummary: fields.browserSummary } : {}),
    ...(fields.browserRead !== undefined ? { browserRead: fields.browserRead } : {}),
    ...(fields.viewport !== undefined ? { viewport: fields.viewport } : {}),
    ...(fields.deviceName !== undefined ? { deviceName: fields.deviceName } : {}),
    ...(fields.readResult !== undefined ? { readResult: fields.readResult } : {}),
    ...(fields.envChange !== undefined ? { envChange: fields.envChange } : {}),
    ...(fields.proposal !== undefined ? { proposal: fields.proposal } : {}),
  };
}

// --- bootstrap sessions: R5-R7 ------------------------------------------------

interface BootstrapGroup {
  readonly founderCallId: string;
  readonly members: BootstrapMember[];
  readonly joinedImports: BootstrapMember[];
  readonly sessionIds: Set<string>;
  intent?: string;
  closedPhase?: "reset";
}

function bootstrapGroupPhase(group: BootstrapGroup): ZeropsOperationPhase {
  if (group.closedPhase !== undefined) {
    return group.closedPhase;
  }
  // Once ANY member has decoded a plan, the SESSION's own phase is read off
  // that plan (done once its terminal step landed, running otherwise) — a
  // step failing (a failed continuation, a refused re-`start`) is a failed
  // STEP inside a still-open session, never a failed session.
  // A setup answered early is the exception: its own end, brought by a later call, can fail it.
  if (group.members.some((member) => member.carried && member.call.status === "failed")) {
    return "failed";
  }
  if (bootstrapLatestPlanCard(group.members) !== undefined) {
    return bootstrapPlanIsTerminal(group.members) ? "done" : "running";
  }
  const latest = group.members[group.members.length - 1]!;
  return phaseFor(latest.call.status);
}

function importJoinsOpenGroup(call: ZeropsCall, group: BootstrapGroup): boolean {
  const decoded = decodeCall(call);
  const importedHostnames = readImport(decoded).hostnames;
  const targetsDocument = bootstrapPlanTargetsDocument(group.members);
  if (targetsDocument === undefined) {
    return true;
  }
  const targets = new Set(bootstrapDecodedPlanTargetHostnames(targetsDocument));
  if (targets.size === 0) {
    return true;
  }
  if (importedHostnames.length === 0) {
    return true;
  }
  return importedHostnames.every((hostname) => targets.has(hostname));
}

interface BootstrapFoldState {
  readonly groups: BootstrapGroup[];
  open: BootstrapGroup | undefined;
  pendingIntent: string | undefined;
}

function foldBootstrap(call: ZeropsCall, state: BootstrapFoldState): void {
  const decoded = decodeCall(call);
  const sessionId = decoded.card?.kind === "plan" ? decoded.card.sessionId : undefined;
  const member: BootstrapMember = { call, decoded };

  if (isBootstrapStartWithRoute(call.input, call.resultText)) {
    if (sessionId !== undefined) {
      const existing = state.groups.find((g) => g.sessionIds.has(sessionId));
      if (existing !== undefined) {
        existing.members.push(member);
        closeIfTerminal(existing, state);
        return;
      }
    }
    const isWorkflowActive =
      call.status === "failed" &&
      decoded.card?.kind === "error" &&
      decoded.card.code === "WORKFLOW_ACTIVE";
    if (isWorkflowActive && state.open !== undefined) {
      state.open.members.push(member);
      return;
    }
    // a genuine new founder supersedes whatever session is currently open.
    if (state.open !== undefined) {
      state.open.closedPhase = "reset";
      state.open = undefined;
    }
    const intent = readInputString(call.input, "intent") ?? state.pendingIntent;
    const group: BootstrapGroup = {
      founderCallId: call.id,
      members: [member],
      joinedImports: [],
      sessionIds: sessionId !== undefined ? new Set([sessionId]) : new Set(),
      ...(intent !== undefined ? { intent } : {}),
    };
    state.groups.push(group);
    state.open = group;
    return;
  }

  // a continuation (complete / skip / resume / reset, or another bootstrap-shaped call)
  let target =
    sessionId !== undefined ? state.groups.find((g) => g.sessionIds.has(sessionId)) : undefined;
  if (
    target === undefined &&
    state.open !== undefined &&
    (sessionId === undefined || state.open.sessionIds.size === 0)
  ) {
    target = state.open;
  }
  if (target === undefined) {
    target = {
      founderCallId: call.id,
      members: [],
      joinedImports: [],
      sessionIds: sessionId !== undefined ? new Set([sessionId]) : new Set(),
    };
    state.groups.push(target);
    state.open = target;
  }
  if (sessionId !== undefined) {
    target.sessionIds.add(sessionId);
  }
  target.members.push(member);

  if (readInputString(call.input, "action") === "reset") {
    target.closedPhase = "reset";
    if (state.open === target) {
      state.open = undefined;
    }
    return;
  }
  closeIfTerminal(target, state);
}

function foldBootstrapEnds(call: ZeropsCall, state: BootstrapFoldState): void {
  for (const { sessionId, member } of bootstrapEndsIn(call)) {
    const group = state.groups.find((g) => g.sessionIds.has(sessionId));
    if (group === undefined || group.closedPhase !== undefined) continue;
    group.members.push(member);
    if (member.call.status === "failed" && state.open === group) state.open = undefined;
    closeIfTerminal(group, state);
  }
}

function closeIfTerminal(group: BootstrapGroup, state: BootstrapFoldState): void {
  if (state.open === group && bootstrapPlanIsTerminal(group.members)) {
    state.open = undefined;
  }
}

/**
 * A setup zcp answered early whose end no answer brought: the turn that waits for it can still
 * bring it, and once that turn is over only the processes it named say how it stands.
 */
function unbroughtEnd(
  group: BootstrapGroup,
  context: OperationBuildContext,
):
  | {
      readonly phase: "running" | "failed" | "uncertain";
      readonly members: ReadonlyArray<BootstrapMember>;
      readonly processIds?: ReadonlyArray<string> | undefined;
    }
  | undefined {
  if (bootstrapGroupPhase(group) !== "running") return undefined;
  const turnId = group.members[group.members.length - 1]!.call.turnId;
  if (turnId !== null && turnId === context.runningTurnId) return undefined;
  const handed = group.members
    .map((member) => readHandedBack(member.call, context))
    .findLast((read) => read !== undefined);
  if (handed === undefined) return undefined;
  const { status } = handed.call;
  if (status === "failed") {
    const { call } = handed;
    const member: BootstrapMember = { call, decoded: decodeCall(call), carried: true };
    return { phase: "failed", members: [...group.members, member] };
  }
  const runs = status === "inProgress" && handed.uncertain === undefined;
  return {
    // Its services were made, but whether the setup was finished nobody said.
    phase: runs ? "running" : "uncertain",
    members: group.members,
    ...(status === "inProgress" ? { processIds: handed.processIds } : {}),
  };
}

function buildBootstrapOperation(
  group: BootstrapGroup,
  context: OperationBuildContext,
): ZeropsOperation {
  const founder = group.members[0]!;
  const unbrought = unbroughtEnd(group, context);
  const phase = unbrought?.phase ?? bootstrapGroupPhase(group);
  const members = unbrought?.members ?? group.members;
  const fields = buildBootstrapFields(members, phase, group.joinedImports, group.intent);
  const plan = bootstrapLatestPlanCard(group.members);
  const stood = bootstrapStoodStages(group.members);
  const made = group.joinedImports.flatMap(({ decoded }) =>
    readImport(decoded).steps.flatMap((step) => (step.state === "done" ? [step.id] : [])),
  );
  const latest = group.members[group.members.length - 1]!;
  const firstReturn = group.members.find((member) => member.call.settledAt !== undefined)?.call
    .settledAt;
  const waitedOn = latest.call.status === "inProgress" ? latest : founder;
  return {
    key: `bootstrap:${group.founderCallId}`,
    kind: "bootstrap",
    phase,
    ...anchorOf(founder.call),
    ...(phase !== "running" && unbrought === undefined
      ? { settledAt: latest.call.settledAt ?? latest.call.startedAt }
      : {}),
    ...(unbrought?.processIds === undefined ? {} : { processIds: unbrought.processIds }),
    // Where it first returned: a follow-up call of its session never moves its line.
    ...(firstReturn !== undefined ? { returnedAt: firstReturn } : {}),
    ...(latest.call.status === "inProgress" ? { openedAt: latest.call.startedAt } : {}),
    ...(waitedOn.call.responseId !== undefined ? { responseId: waitedOn.call.responseId } : {}),
    turnId: founder.call.turnId,
    subject: fields.subject,
    kicker: fields.kicker,
    voice: fields.voice,
    voiceSource: fields.voiceSource,
    statusWord: fields.statusWord,
    ...(fields.closing !== undefined ? { closing: fields.closing } : {}),
    steps: fields.steps,
    links: fields.links,
    callIds: [
      ...group.members.filter((m) => !m.carried).map((m) => m.call.id),
      ...group.joinedImports.map((m) => m.call.id),
    ],
    ...(fields.target !== undefined ? { target: fields.target } : {}),
    hasResult: fields.hasResult,
    ...(stood === undefined ? {} : { stood }),
    ...(made.length === 0 ? {} : { made }),
    session: {
      sessionIds: [...group.sessionIds],
      ...(group.intent !== undefined ? { intent: group.intent } : {}),
      completed: plan?.completed ?? 0,
      total: plan?.total ?? 0,
    },
  };
}

// --- the fold ------------------------------------------------------------------

interface ZeropsOperationsReduction {
  readonly operations: ReadonlyArray<ZeropsOperation>;
  readonly genericCalls: ReadonlyArray<ZeropsCall>;
}

/** `reduceZeropsOperations` in anchor order — one object per thing done to the project. */
export function reduceZeropsOperations(
  calls: ReadonlyArray<ZeropsCall>,
  read: OperationBuildContext,
): ZeropsOperationsReduction {
  const ordered = [...calls].sort((a, b) => compareAnchors(anchorOf(a), anchorOf(b)));
  const context = withWaitAnswers(ordered, read);

  const bootstrapState: BootstrapFoldState = {
    groups: [],
    open: undefined,
    pendingIntent: undefined,
  };
  const standaloneCalls: StandaloneCall[] = [];
  const genericCalls: ZeropsCall[] = [];

  // Every call is a card of its own: a retry never merges into an earlier
  // card, which would remove a row mid-turn and rewrite what an older card
  // already showed. A failed hand-over a later one took is no card at all
  // (`handoverTakenLater`): the hand-over is one act, read as its outcome.
  for (const call of ordered) {
    if (call.agentInternal) {
      continue;
    }
    foldBootstrapEnds(call, bootstrapState);
    const visibility = classifyZeropsCall(call.toolName, call.input, call.status, call.resultText);

    if (visibility === "hidden" || visibility === "pending-unclassifiable") {
      if (
        isBootstrapRouteMenuStart(call.input, call.resultText) ||
        isBootstrapGuideAnswer(call.input, call.resultText)
      ) {
        const intent = readInputString(call.input, "intent");
        if (intent !== undefined) {
          bootstrapState.pendingIntent = intent;
        }
      }
      continue;
    }
    if (visibility === "generic") {
      genericCalls.push(call);
      continue;
    }

    const kind = determineKind(call);
    if (kind === "bootstrap") {
      foldBootstrap(call, bootstrapState);
      bootstrapState.pendingIntent = undefined;
      continue;
    }
    if (
      kind === "import" &&
      bootstrapState.open !== undefined &&
      importJoinsOpenGroup(call, bootstrapState.open)
    ) {
      const standing = readHandedBack(call, context)?.call ?? call;
      bootstrapState.open.joinedImports.push({ call: standing, decoded: decodeCall(standing) });
      continue;
    }

    if (kind === "standup") {
      const earlier = standaloneCalls.flatMap((standalone) =>
        standalone.kind === "standup"
          ? [readHandedBack(standalone.call, context)?.call ?? standalone.call]
          : [],
      );
      standaloneCalls.push({ kind, call, earlier });
      continue;
    }
    standaloneCalls.push({ kind, call });
  }

  const handovers = draftHandoversByTurn(genericCalls);
  const operations = [
    ...bootstrapState.groups.map((group) => buildBootstrapOperation(group, context)),
    ...standaloneCalls.flatMap((standalone) =>
      handoverTakenLater(standalone, handovers)
        ? []
        : [buildStandaloneOperation(standalone, context, handovers)],
    ),
  ].sort((a, b) => compareAnchors(a, b));

  return { operations: refusalsOnTheirTurnsDraft(operations, genericCalls), genericCalls };
}
