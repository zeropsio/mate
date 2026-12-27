import {
  PIPELINE_SLOTS,
  failedPipelineSlots,
  queuedPipelineSlots,
} from "../../activity/observedSteps.ts";
import { type DeployBuildRead, buildReadOf } from "../../activity/deployBuild.ts";
import { deployFailureWords, readFailureClassification } from "../../operations/failureWords.ts";
import type { PipelineState } from "../../activity/pipelineState.ts";
import { readRecordArray, readString } from "../../cards/decode.ts";
import { type ZeropsDeployCard, decodeDeployResult } from "../../cards/payloads.ts";
import {
  GIT_PUSH_LABEL,
  OPEN_IN_ZEROPS,
  gitPushStepLabel,
  gitPushVoice,
  operationClosing,
  operationStatusWord,
} from "../../operations/phrases.ts";
import { zeropsProjectUrl } from "../../gui.ts";
import { NO_RESTARTS, type RestartProcess, readRestart } from "../../restart.ts";
import {
  type DeployEnd,
  endNow,
  leadingEnd,
  phaseOfEnd,
  readNotSent,
  saysOfEnd,
  unreportedDeploy,
} from "../deployEnd.ts";
import { decodeGitPushResult, type GitPushResult } from "./gitPush.ts";
import type {
  ZeropsCall,
  ZeropsOperation,
  ZeropsOperationLink,
  ZeropsOperationPhase,
  ZeropsOperationStep,
  ZeropsOperationVersion,
} from "../types.ts";
import {
  type BuiltCardFields,
  type DecodedEntry,
  type ErrorInfo,
  KIND_LABEL,
  type OperationBuildContext,
  UNREPORTED_STEP_STATUS,
  buildStep,
  decodeCall,
  errorInfoFor,
  explanationField,
  failedCallReason,
  firstLine,
  gatedStatusWord,
  mateVoiceFor,
  deployCallPhase,
  pickFirst,
  readInputString,
  urlHost,
} from "./shared.ts";

const BUILD_OF_PROCESS = {
  running: "running",
  done: "finished",
  uncertain: "unobservable",
} as const;

/** Where the ends of a result stand now, each by the version or the process it named. */
function endsNow(
  ends: ReadonlyArray<DeployEnd>,
  context: OperationBuildContext,
): ReadonlyArray<DeployEnd> {
  const process = (id: string): DeployBuildRead => {
    const source: RestartProcess = { id, actionName: "", status: "RUNNING" };
    const reading = context.restarts?.(source) ?? readRestart(NO_RESTARTS, source);
    return reading.phase === "failed"
      ? buildReadOf(reading.process.status)
      : BUILD_OF_PROCESS[reading.phase];
  };
  return ends.map((end) => endNow(end, { version: context.builds, process }));
}

/**
 * A deploy call may return while what it started still runs: its card then stands as its deploys
 * do. One that did not return keeps its own phase, unless its result names a failure.
 */
function deployPhase(call: ZeropsCall, end: DeployEnd | undefined): ZeropsOperationPhase {
  const basePhase = deployCallPhase(call);
  const ended = end === undefined ? basePhase : phaseOfEnd(end);
  return basePhase === "done" || ended === "failed" ? ended : basePhase;
}

const statusOfEnd = (end: DeployEnd | undefined) => ({
  building: end?.word === "running",
  cancelled: end?.word === "cancelled",
});

const firstLineOf = (why: string | undefined): string | undefined =>
  why === undefined ? undefined : firstLine(why);

/** Why a deploy ended as it did, or why nobody knows its end yet. */
function reasonOfEnd(end: DeployEnd): string | undefined {
  const words =
    end.class === undefined
      ? undefined
      : deployFailureWords({
          category: end.class,
          signals: end.failedIn === "prepare" ? ["prepare"] : [],
        });
  return saysOfEnd(end) ?? words ?? firstLineOf(end.why);
}

/** A start-up that failed says why in its own log, any earlier step in the build's. */
function explanationOfEnd(
  end: DeployEnd,
  logs: Pick<ZeropsDeployCard, "buildLogs" | "runtimeLogs"> = {},
): ReturnType<typeof explanationField> {
  if (end.word === "cancelled") return {}; // its status word says it all
  const { buildLogs = [], runtimeLogs = [] } = logs;
  const [own, other] =
    end.failedIn === "init" ? [runtimeLogs, buildLogs] : [buildLogs, runtimeLogs];
  return explanationField(reasonOfEnd(end), own.length > 0 ? own : other);
}

/** Its address once it is live; the project in Platform where nothing here can say how it ended. */
export function deployLinks(
  phase: ZeropsOperationPhase,
  subdomainUrl: string | undefined,
  projectId: string | undefined,
): ReadonlyArray<ZeropsOperationLink> {
  if (phase === "done" && subdomainUrl !== undefined) {
    return [{ label: urlHost(subdomainUrl), url: subdomainUrl }];
  }
  if (phase === "uncertain" && projectId !== undefined) {
    return [{ label: OPEN_IN_ZEROPS, url: zeropsProjectUrl(projectId) }];
  }
  return [];
}

/** The pipeline slot of the step a deploy failed in. */
const FAILED_SLOT = {
  build: "RUN_BUILD_COMMANDS",
  prepare: "RUN_PREPARE_COMMANDS",
  init: "DEPLOY",
} satisfies Record<NonNullable<DeployEnd["failedIn"]>, keyof PipelineState>;

/**
 * A single-service deploy holds the pipeline's five slots from birth to
 * settle, whether or not the card was open to observe them: queued while it
 * runs, then read from the result — the slot a failure names and the ones
 * around it, else every slot under the call's own phase.
 */
function deploySlots(
  phase: ZeropsOperationPhase,
  failedIn?: DeployEnd["failedIn"],
): ReadonlyArray<ZeropsOperationStep> {
  if (phase === "running") {
    return queuedPipelineSlots();
  }
  if (failedIn !== undefined) {
    return failedPipelineSlots(FAILED_SLOT[failedIn]);
  }
  return PIPELINE_SLOTS.map(({ id, label }) => buildStep(id, label, UNREPORTED_STEP_STATUS[phase]));
}

export function buildDeployFields(
  call: ZeropsCall,
  context: OperationBuildContext,
): BuiltCardFields {
  if (call.toolName === "zerops_deploy_batch") {
    return buildDeployBatchFields(call, context);
  }
  const decoded = decodeCall(call);
  // A failed call's document is zcp's error, never a push result.
  const pushed = call.status === "failed" ? undefined : decodeGitPushResult(decoded.document);
  if (pushed !== undefined || readInputString(call.input, "strategy") === GIT_PUSH_STRATEGY) {
    return buildGitPushFields(call, context, decoded, pushed);
  }
  const errorInfo = errorInfoFor(call, decoded);
  const card = decoded.card?.kind === "deploy" ? decoded.card : undefined;
  const [end] = card === undefined ? [] : endsNow([card.end], context);
  const phase = deployPhase(call, end);
  const subject =
    pickFirst(readInputString(call.input, "targetService"), card?.target) ?? "the service";
  const { voice, voiceSource } = mateVoiceFor("deploy", subject);

  // decodeZeropsCard never returns a "deploy" card once the tool call itself
  // failed (it returns the error card, or nothing) — the failing step still
  // needs naming, so a failed call's document is read as a deploy result here.
  const result =
    card ?? (decoded.document !== undefined ? decodeDeployResult(decoded.document) : undefined);
  const steps = deploySlots(phase, (end ?? result?.end)?.failedIn);

  const links = deployLinks(phase, card?.subdomainUrl, context.projectId);

  const closing =
    phase === "running"
      ? undefined
      : phase === "failed"
        ? operationClosing("deploy", "failed", {
            errorFirstLine:
              errorInfo !== undefined
                ? firstLine(errorInfo.message)
                : end === undefined
                  ? undefined
                  : (saysOfEnd(end) ?? firstLineOf(end.why) ?? reasonOfEnd(end)),
          })
        : phase === "done" && card !== undefined
          ? operationClosing("deploy", "done", { host: subject })
          : phase === "done"
            ? "Finished."
            : operationClosing("deploy", phase, {});

  return {
    subject,
    kicker: `${KIND_LABEL.deploy} · ${subject}`,
    voice,
    voiceSource,
    statusWord: gatedStatusWord(
      "deploy",
      phase,
      card !== undefined,
      call.resultText !== undefined,
      statusOfEnd(end),
    ),
    ...(closing !== undefined ? { closing } : {}),
    steps,
    links,
    target: { hostname: subject },
    hasResult: decoded.document !== undefined,
    ...((phase === "running" || phase === "uncertain") && end?.process !== undefined
      ? { processIds: [end.process] }
      : versionField(result)),
    ...(end !== undefined && phaseOfEnd(end) !== phase
      ? {}
      : deployExplanation(decoded, end ?? result?.end, result, errorInfo)),
    phaseOverride: phase,
  };
}

function deployExplanation(
  decoded: DecodedEntry,
  end: DeployEnd | undefined,
  logs: ZeropsDeployCard | undefined,
  errorInfo: ErrorInfo | undefined,
): ReturnType<typeof explanationField> {
  const fromEnd = end === undefined ? {} : explanationOfEnd(end, logs);
  if (fromEnd.explanation !== undefined || errorInfo === undefined) {
    return fromEnd;
  }
  const field = explanationField(failedCallReason(decoded, errorInfo));
  const category = readFailureClassification(decoded.document?.failureClassification)?.category;
  return field.explanation !== undefined && category === "credential"
    ? { explanation: { ...field.explanation, forPerson: true } }
    : field;
}

// --- git push ----------------------------------------------------------------

/** zcp's `strategy` for a push to a git remote (`deployStrategyGitPush`, `internal/tools/deploy_ssh.go`). */
const GIT_PUSH_STRATEGY = "git-push";

/** A git push's own step: every push holds it alone but one whose build is followed. */
const GIT_PUSH_STEP_ID = "push";

/** A call that returned reads as its builds do, or as the push where it started none. */
function gitPushPhase(
  call: ZeropsCall,
  pushed: GitPushResult | undefined,
  end: DeployEnd | undefined,
): ZeropsOperationPhase {
  const phase = deployPhase(call, end);
  return phase === "done" && pushed?.outcome === "refused" ? "failed" : phase;
}

/**
 * One push step for all a push did alone — the call's own phase, or done
 * under a build nobody can read; the pipeline's five slots for a build that
 * runs or ended.
 */
function gitPushSteps(
  phase: ZeropsOperationPhase,
  pushed: GitPushResult | undefined,
  end: DeployEnd | undefined,
): ReadonlyArray<ZeropsOperationStep> {
  if (end !== undefined) {
    return end.word === "not-known"
      ? [buildStep(GIT_PUSH_STEP_ID, GIT_PUSH_LABEL, "FINISHED")]
      : deploySlots(phase, end.failedIn);
  }
  const label =
    pushed?.outcome === "pushed"
      ? gitPushStepLabel({ branch: pushed.branch, pullRequest: pushed.pullRequest?.number })
      : GIT_PUSH_LABEL;
  return [buildStep(GIT_PUSH_STEP_ID, label, UNREPORTED_STEP_STATUS[phase])];
}

function gitPushClosingFor(
  phase: ZeropsOperationPhase,
  pushed: GitPushResult | undefined,
  end: DeployEnd | undefined,
  failure: string | undefined,
): string | undefined {
  switch (phase) {
    case "running":
      return undefined;
    case "failed":
      return operationClosing("deploy", "failed", { errorFirstLine: failure });
    case "done":
      if (end !== undefined) return operationClosing("deploy", "done", { host: end.service });
      // Its head says it pushed, or that it was up to date, and its step where it went.
      return pushed === undefined ? "Finished." : undefined;
    default:
      return operationClosing("deploy", phase, {});
  }
}

function gitPushExplanation(
  decoded: DecodedEntry,
  pushed: GitPushResult | undefined,
  end: DeployEnd | undefined,
  errorInfo: ErrorInfo | undefined,
): ReturnType<typeof explanationField> {
  if (errorInfo !== undefined) {
    return explanationField(failedCallReason(decoded, errorInfo));
  }
  if (end !== undefined) return explanationOfEnd(end, pushed);
  // A push result's message says the push landed: only a refusal's is the failure.
  return pushed?.outcome === "refused" && pushed.message !== undefined
    ? explanationField(firstLine(pushed.message))
    : {};
}

/**
 * `zerops_deploy` with `strategy: "git-push"` (`GIT_PUSH_LABEL`): a push from
 * the call's first moment — its input says so — to its last, and a deploy
 * only once the build it triggered landed. `pushed` is undefined while the
 * call runs, once it failed, and for a result this build cannot read, which
 * then claims nothing.
 */
function buildGitPushFields(
  call: ZeropsCall,
  context: OperationBuildContext,
  decoded: DecodedEntry,
  pushed: GitPushResult | undefined,
): BuiltCardFields {
  const errorInfo = errorInfoFor(call, decoded);
  const end = leadingEnd(endsNow(pushed?.ends ?? [], context));
  const phase = gitPushPhase(call, pushed, end);
  const subject = readInputString(call.input, "targetService") ?? "the service";
  const { explanation } = gitPushExplanation(decoded, pushed, end, errorInfo);
  const closing = gitPushClosingFor(
    phase,
    pushed,
    end,
    errorInfo === undefined
      ? (explanation?.reason ?? (end && saysOfEnd(end)))
      : firstLine(errorInfo.message),
  );
  return {
    subject,
    kicker: `${GIT_PUSH_LABEL} · ${subject}`,
    strategy: "git-push",
    ...(pushed?.pullRequest !== undefined ? { pullRequest: pushed.pullRequest } : {}),
    voice: gitPushVoice(subject),
    voiceSource: "mate",
    statusWord: gatedStatusWord(
      "deploy",
      phase,
      pushed !== undefined,
      call.resultText !== undefined,
      {
        gitPush: true,
        ...statusOfEnd(end),
        ...(end === undefined ? { resultStatus: pushed?.status } : {}),
      },
    ),
    ...(closing !== undefined ? { closing } : {}),
    steps: gitPushSteps(phase, pushed, end),
    links: deployLinks(phase, undefined, context.projectId),
    target: { hostname: end === undefined || end.service === "" ? subject : end.service },
    ...(end?.version === undefined ? {} : { version: { id: end.version } }),
    hasResult: decoded.document !== undefined,
    ...(explanation === undefined ? {} : { explanation }),
    phaseOverride: phase,
  };
}

/** The targets the agent named, in its order — known from the call's start. */
function batchInputTargets(input: Record<string, unknown>): ReadonlyArray<string> {
  return readRecordArray(input.targets).flatMap((target) => {
    const hostname = readString(target.targetService);
    return hostname === undefined ? [] : [hostname];
  });
}

/** What a call that ended with no entry for a service tells of that service's deploy. */
const UNREPORTED_TARGET = {
  inProgress: "running",
  completed: "not-known",
  failed: "not-known",
  declined: "not-known",
  stopped: "not-known",
  interrupted: "not-known",
} as const satisfies Record<ZeropsCall["status"], DeployEnd["word"]>;

function batchEntryStep(hostname: string, end: DeployEnd): ZeropsOperationStep {
  const standing = phaseOfEnd(end);
  return {
    ...buildStep(
      hostname,
      hostname,
      UNREPORTED_STEP_STATUS[standing],
      standing === "failed" ? reasonOfEnd(end) : undefined,
    ),
    ...(standing === "uncertain" ? { stateLabel: operationStatusWord("deploy", standing) } : {}),
    deployEnd: end,
  };
}

/** A batch has one deploy per service. Only its own step says how each deploy ended. */
export function splitBatchDeploy(operation: ZeropsOperation): ZeropsOperation[] {
  if (operation.kind !== "deploy" || operation.batch !== true || operation.steps.length === 0) {
    return [operation];
  }
  const {
    batch: _batch,
    appVersionIds: _versions,
    version: _version,
    closing: _closing,
    explanation: _why,
    ...shared
  } = operation;
  return operation.steps.map((step) => {
    const end = step.deployEnd;
    const phase =
      end !== undefined
        ? phaseOfEnd(end)
        : step.state === "done" || step.state === "failed"
          ? step.state
          : "running";
    return {
      ...shared,
      key: `${operation.key}:${step.label}`,
      subject: step.label,
      kicker: `${KIND_LABEL.deploy} · ${step.label}`,
      target: { hostname: step.label },
      phase,
      statusWord:
        step.state === "queued" && phase === "running"
          ? step.stateLabel
          : operationStatusWord("deploy", phase, { cancelled: end?.word === "cancelled" }),
      steps: [step],
      links: [],
      ...explanationField(step.note),
    };
  });
}

/**
 * `zerops_deploy_batch`: one step per target. The targets come from the
 * input, so every service has its entry from the call's start and only
 * settles in place when the result lands; a target only the result names is
 * appended after them.
 */
function buildDeployBatchFields(call: ZeropsCall, context: OperationBuildContext): BuiltCardFields {
  const decoded = decodeCall(call);
  const errorInfo = errorInfoFor(call, decoded);
  const batch = decoded.card?.kind === "deployBatch" ? decoded.card : undefined;
  const entries = batch?.entries ?? [];
  const observed = endsNow(
    entries.map((entry) => entry.end),
    context,
  );
  const byHost = new Map(entries.map((entry, index) => [entry.target, observed[index]!]));
  const hostnames = [...new Set([...batchInputTargets(call.input), ...byHost.keys()])];
  // zcp refuses a batch before it sends any deploy, and says why once for all of them.
  const refused =
    errorInfo !== undefined && deployCallPhase(call) === "failed"
      ? { error: failedCallReason(decoded, errorInfo) }
      : undefined;
  const ends = hostnames.map(
    (host) =>
      byHost.get(host) ??
      (refused === undefined
        ? unreportedDeploy(host, UNREPORTED_TARGET[call.status])
        : readNotSent(host, refused)),
  );
  const end = leadingEnd(ends);
  const phase = deployPhase(call, end);
  const subject = hostnames.length > 0 ? hostnames.join(", ") : "the services";
  const { voice, voiceSource } = mateVoiceFor("deploy", subject);
  const steps = hostnames.map((host, index) => batchEntryStep(host, ends[index]!));
  const { explanation } =
    errorInfo !== undefined
      ? explanationField(failedCallReason(decoded, errorInfo))
      : end === undefined
        ? {}
        : explanationOfEnd(end, entries[observed.indexOf(end)]?.result);
  // zcp counted what it saw: a build that ended since is counted here.
  const summary = observed.every((now, index) => now === entries[index]?.end)
    ? batch?.summary
    : `${ends.length} deployed`;
  const closing =
    phase === "running"
      ? undefined
      : phase === "failed"
        ? operationClosing("deploy", "failed", {
            errorFirstLine:
              errorInfo === undefined
                ? (explanation?.reason ?? (end && saysOfEnd(end)))
                : firstLine(errorInfo.message),
          })
        : phase === "done" && summary !== undefined
          ? summary
          : phase === "done"
            ? "Finished."
            : operationClosing("deploy", phase, {});
  const firstHost = hostnames[0];
  const appVersionIds = entries.flatMap(({ end: { version } }) =>
    version === undefined ? [] : [version],
  );

  return {
    subject,
    kicker: `${KIND_LABEL.deploy} · ${subject}`,
    voice,
    voiceSource,
    statusWord: gatedStatusWord(
      "deploy",
      phase,
      batch !== undefined,
      call.resultText !== undefined,
      { cancelled: ends.length > 0 && ends.every(({ word }) => word === "cancelled") },
    ),
    ...(closing !== undefined ? { closing } : {}),
    steps,
    links: deployLinks(phase, undefined, context.projectId),
    ...(firstHost !== undefined ? { target: { hostname: firstHost } } : {}),
    batch: true,
    ...(appVersionIds.length > 0 ? { appVersionIds } : {}),
    hasResult: decoded.document !== undefined,
    ...(explanation === undefined ? {} : { explanation }),
    phaseOverride: phase,
  };
}

function versionField(card: ZeropsDeployCard | undefined): { version?: ZeropsOperationVersion } {
  if (card === undefined || (card.end.version ?? card.versionName) === undefined) {
    return {};
  }
  return {
    version: {
      ...(card.end.version !== undefined ? { id: card.end.version } : {}),
      ...(card.versionName !== undefined ? { name: card.versionName } : {}),
    },
  };
}
