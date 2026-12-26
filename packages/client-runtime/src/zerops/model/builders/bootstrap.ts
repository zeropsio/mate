/**
 * The bootstrap session card — the only multi-call operation. A group's
 * `members` are every call folded into the session (founder first);
 * `operations.ts` owns closure (R7) and passes the already-decided `phase`
 * in, since that decision needs more than one call's own status.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { callCardSource, readRecord, readRecordArray, readString } from "../../cards/decode.ts";
import type { ZeropsCardPayload } from "../../cards/payloads.ts";
import { bootstrapStartRoute } from "../classify.ts";
import { operationClosing, operationVoice, sentenceCase } from "../../operations/phrases.ts";
import type {
  ZeropsCall,
  ZeropsOperationPhase,
  ZeropsOperationStep,
  ZeropsStoodStage,
} from "../types.ts";
import {
  type BuiltCardFields,
  type DecodedEntry,
  UNREPORTED_STEP_STATUS,
  buildStep,
  decodeCall,
  errorInfoFor,
  firstLine,
  firstParagraph,
  gatedStatusWord,
  readInputString,
} from "./shared.ts";
import { readImport } from "./importCard.ts";

export interface BootstrapMember {
  readonly call: ZeropsCall;
  readonly decoded: DecodedEntry;
  /** The setup's end inside another call's answer; that call keeps a card of its own. */
  readonly carried?: true;
}

/**
 * The ends of setups zcp answered early, inside this call's answer: a wait's `results`, or the
 * `start` beside what the call itself answers.
 */
export function bootstrapEndsIn(
  call: ZeropsCall,
): ReadonlyArray<{ readonly sessionId: string; readonly member: BootstrapMember }> {
  // Read of every call at every derivation, so a result without the word is not parsed for it.
  if (call.resultText?.includes('"sessionId"') !== true) return [];
  const document = callCardSource(call)?.document;
  const waited = call.toolName === "zerops_process" ? readRecordArray(document?.results) : [];
  return [document, ...waited].flatMap((answer) => {
    const start = readRecord(answer?.start) ?? (answer === document ? undefined : answer);
    const sessionId = readString(start?.sessionId);
    const failed = start?.failed === true;
    if (sessionId === undefined || (!failed && readRecord(start?.progress) === undefined))
      return [];
    const end: ZeropsCall = {
      ...call,
      toolName: "zerops_workflow",
      input: {},
      status: failed ? "failed" : "completed",
      resultText: JSON.stringify(failed ? answer : start),
    };
    return [{ sessionId, member: { call: end, decoded: decodeCall(end), carried: true } }];
  });
}

function latestPlan(members: ReadonlyArray<BootstrapMember>):
  | {
      member: BootstrapMember;
      document: Record<string, unknown>;
      card: Extract<ZeropsCardPayload, { kind: "plan" }>;
    }
  | undefined {
  for (let i = members.length - 1; i >= 0; i--) {
    const member = members[i]!;
    if (member.decoded.card?.kind === "plan" && member.decoded.document !== undefined) {
      return { member, document: member.decoded.document, card: member.decoded.card };
    }
  }
  return undefined;
}

/** The latest decoded plan document across `members`, or `undefined` — used for R7 closure. */
export function bootstrapLatestPlanCard(
  members: ReadonlyArray<BootstrapMember>,
): Extract<ZeropsCardPayload, { kind: "plan" }> | undefined {
  return latestPlan(members)?.card;
}

/**
 * The stages the session stood up and what each shows, from its latest answer that reports its
 * plan's parts; none where zcp says it of no part.
 */
export function bootstrapStoodStages(
  members: ReadonlyArray<BootstrapMember>,
): ReadonlyArray<ZeropsStoodStage> | undefined {
  const answer = members.findLast(({ decoded }) => Array.isArray(decoded.document?.parts));
  if (answer === undefined) return undefined;
  const at = answer.call.settledAt ?? answer.call.startedAt;
  const parts = answer.decoded.document?.parts as ReadonlyArray<unknown>;
  const stages = parts.flatMap((part): ReadonlyArray<ZeropsStoodStage> => {
    const record = readRecord(part);
    const hostname = readString(record?.hostname);
    const serves = readString(record?.serves);
    return hostname === undefined || (serves !== "main" && serves !== "placeholder")
      ? []
      : [{ hostname, serves, at }];
  });
  return stages.length === 0 ? undefined : stages;
}

/** R7: the plan's own terminal step — `completed === total` and no `current` left to act on. */
export function bootstrapPlanIsTerminal(members: ReadonlyArray<BootstrapMember>): boolean {
  const plan = latestPlan(members);
  if (plan === undefined) {
    return false;
  }
  return plan.card.completed >= plan.card.total && readRecord(plan.document.current) === undefined;
}

function readAttestation(document: Record<string, unknown>, step: string): string | undefined {
  const current = readRecord(document.current);
  const priorContext = current !== undefined ? readRecord(current.priorContext) : undefined;
  const attestations =
    priorContext !== undefined ? readRecord(priorContext.attestations) : undefined;
  return attestations !== undefined ? readString(attestations[step]) : undefined;
}

function readPlanTargets(
  document: Record<string, unknown>,
): ReadonlyArray<Record<string, unknown>> {
  const current = readRecord(document.current);
  const priorContext = current !== undefined ? readRecord(current.priorContext) : undefined;
  const plan = priorContext !== undefined ? readRecord(priorContext.plan) : undefined;
  return plan !== undefined ? readRecordArray(plan.targets) : [];
}

/** Every hostname a decoded bootstrap document's plan currently names — used by R6's import join. */
export function bootstrapDecodedPlanTargetHostnames(
  document: Record<string, unknown>,
): ReadonlyArray<string> {
  return readPlanTargets(document).flatMap((target) => {
    const runtime = readRecord(target.runtime);
    const hostname = runtime !== undefined ? readString(runtime.devHostname) : undefined;
    return hostname !== undefined ? [hostname] : [];
  });
}

/**
 * zcp's bootstrap steps in words a person knows: its step names ("Discover", "Provision", "Close")
 * read as a developer console (a run 2 follow-up). A step it adds later is said by its name.
 */
const BOOTSTRAP_STEP_WORDS: Readonly<Record<string, string>> = {
  discover: "Plan the services",
  provision: "Create the services",
  close: "Finish the setup",
};

/**
 * The same steps on the route a Mate plans itself: its plan call creates the services and waits
 * until they stand (zcp's pooled plan), so what is left after it is zcp's check of them.
 */
const PLANNED_STEP_WORDS: Readonly<Record<string, string>> = {
  ...BOOTSTRAP_STEP_WORDS,
  discover: "Plan and create the services",
  provision: "Check the services",
};

/**
 * The latest member whose result still carries `current.priorContext.plan.targets`.
 *
 * The plan is fixed once `discover` completes, but the session's own LATEST
 * result (typically `close`, once every step is `complete`) reports no
 * `current` step at all — there is nothing left to act on — so it carries no
 * plan either. The kicker still needs the plan, so this looks past the
 * newest result to the last one that had it.
 */
export function bootstrapPlanTargetsDocument(
  members: ReadonlyArray<BootstrapMember>,
): Record<string, unknown> | undefined {
  for (let i = members.length - 1; i >= 0; i--) {
    const document = members[i]!.decoded.document;
    if (document !== undefined && readPlanTargets(document).length > 0) {
      return document;
    }
  }
  return undefined;
}

/**
 * The hostnames a bootstrap kicker names.
 *
 * `route=adopt` names every target — adopting is precisely taking over
 * runtimes that already exist, so "existing" is not a reason to drop one.
 * Otherwise it names only what this bootstrap actually creates: a target
 * whose own runtime is new, plus any dependency the plan resolves as
 * `CREATE`.
 */
function readPlanKickerHostnames(
  document: Record<string, unknown>,
  route: string | undefined,
): string[] {
  const targets = readPlanTargets(document);
  if (route === "adopt") {
    return targets.flatMap((target) => {
      const runtime = readRecord(target.runtime);
      const hostname = runtime !== undefined ? readString(runtime.devHostname) : undefined;
      return hostname !== undefined ? [hostname] : [];
    });
  }
  return targets.flatMap((target) => {
    const runtime = readRecord(target.runtime);
    const hostname = runtime !== undefined ? readString(runtime.devHostname) : undefined;
    const ownHostname = hostname !== undefined && runtime?.isExisting !== true ? [hostname] : [];
    const createdDependencies = readRecordArray(target.dependencies).flatMap((dependency) =>
      readString(dependency.resolution) === "CREATE" &&
      readString(dependency.hostname) !== undefined
        ? [readString(dependency.hostname)!]
        : [],
    );
    return [...ownHostname, ...createdDependencies];
  });
}

const HOSTNAME_TOKEN = /^[a-z0-9]+$/;

/** The bold names in a bootstrap `message`, when the plan's own targets are absent. */
function readMessageBoldNames(message: string): string[] {
  const matches = [...message.matchAll(/\*\*([^*]+)\*\*/g)];
  return matches.flatMap((m) => {
    const token = m[1]?.split(" ")[0]?.trim();
    return token !== undefined && HOSTNAME_TOKEN.test(token) ? [token] : [];
  });
}

function joinedImportProvisionNote(joinedImports: ReadonlyArray<BootstrapMember>): {
  note?: string;
  failed: boolean;
  errorFirstLine?: string;
} {
  const latest = joinedImports[joinedImports.length - 1];
  if (latest === undefined || latest.call.status === "inProgress") {
    return { failed: false };
  }
  if (latest.call.status === "failed") {
    const errorInfo = errorInfoFor(latest.call, latest.decoded);
    return {
      failed: true,
      errorFirstLine: errorInfo !== undefined ? firstLine(errorInfo.message) : "Import failed.",
    };
  }
  const read = readImport(latest.decoded);
  const note = oneOrMany(
    read.hostnames.length,
    `${read.hostnames[0]} created`,
    `${read.hostnames.length} processes finished`,
  );
  return { note, failed: false };
}

function bootstrapVoiceFor(
  intentInput: string | undefined,
  subject: string,
): { voice: string; voiceSource: "agent" | "mate" } {
  const trimmed = intentInput?.trim();
  if (trimmed !== undefined && trimmed.length > 0 && trimmed.length <= 300) {
    return { voice: trimmed, voiceSource: "agent" };
  }
  return { voice: operationVoice("bootstrap", subject), voiceSource: "mate" };
}

export function buildBootstrapFields(
  members: ReadonlyArray<BootstrapMember>,
  phase: ZeropsOperationPhase,
  joinedImports: ReadonlyArray<BootstrapMember>,
  intent: string | undefined,
): BuiltCardFields {
  const founder = members[0]!;
  const latestMember = members[members.length - 1]!;
  const plan = latestPlan(members);

  const route = bootstrapStartRoute(founder.call.input, founder.call.resultText);
  const targetsDocument = bootstrapPlanTargetsDocument(members);
  const targets =
    targetsDocument !== undefined ? readPlanKickerHostnames(targetsDocument, route) : [];
  const targetHostnames =
    targets.length > 0
      ? targets
      : plan !== undefined && plan.card.message !== undefined
        ? readMessageBoldNames(plan.card.message)
        : [];
  const subject = targetHostnames.length > 0 ? targetHostnames.join(", ") : "the project";

  const kicker =
    route === "adopt"
      ? `Adopt · ${subject}`
      : targetHostnames.length === 1
        ? `New service · ${targetHostnames[0]}`
        : oneOrMany(
            targetHostnames.length,
            "New service",
            `New services · ${targetHostnames.length}`,
          );

  const { voice, voiceSource } = bootstrapVoiceFor(intent, subject);
  const errorInfo = errorInfoFor(latestMember.call, latestMember.decoded);
  const joinedImportInfo = joinedImportProvisionNote(joinedImports);

  // A pending continuation (no result yet) names the step it targets in its
  // own `input.step` — the latest known plan can't reflect that yet, so it
  // renders as running regardless of what that plan last said about it.
  const pendingStep =
    latestMember.call.status === "inProgress"
      ? readInputString(latestMember.call.input, "step")
      : undefined;

  const stepIndexRunning =
    plan !== undefined ? plan.card.steps.findIndex((s) => s.status === "in_progress") : -1;
  const trailingFailure =
    plan !== undefined
      ? members.slice(members.indexOf(plan.member) + 1).find((m) => m.call.status === "failed")
      : members.length === 1 && founder.call.status === "failed"
        ? founder
        : undefined;

  const words = route === "classic" ? PLANNED_STEP_WORDS : BOOTSTRAP_STEP_WORDS;
  const steps: ZeropsOperationStep[] =
    plan === undefined
      ? []
      : plan.card.steps.flatMap((step, index) => {
          // zcp skips a step that has nothing to do: it is no part of this setup.
          if (step.status === "skipped") return [];
          const label = words[step.name] ?? sentenceCase(step.name);
          if (pendingStep === step.name) {
            return buildStep(step.name, label, "in_progress");
          }
          const attestation = readAttestation(plan.document, step.name);
          const importNote = step.name === "provision" ? joinedImportInfo.note : undefined;
          const note = attestation ?? importNote;
          if (trailingFailure !== undefined && index === stepIndexRunning) {
            const failureInfo = errorInfoFor(trailingFailure.call, trailingFailure.decoded);
            return buildStep(
              step.name,
              label,
              "FAILED",
              failureInfo !== undefined ? firstLine(failureInfo.message) : undefined,
            );
          }
          if (
            step.name === "provision" &&
            joinedImportInfo.failed &&
            step.status === "in_progress"
          ) {
            return buildStep(step.name, label, "FAILED", joinedImportInfo.errorFirstLine);
          }
          return buildStep(
            step.name,
            label,
            phase === "uncertain" && step.status === "in_progress"
              ? UNREPORTED_STEP_STATUS.uncertain
              : step.status,
            note,
          );
        });

  const messageFirstParagraph =
    plan?.card.message !== undefined ? firstParagraph(plan.card.message) : undefined;

  const closing =
    phase === "running"
      ? undefined
      : phase === "failed"
        ? operationClosing("bootstrap", "failed", {
            errorFirstLine: errorInfo !== undefined ? firstLine(errorInfo.message) : undefined,
          })
        : phase === "done"
          ? operationClosing("bootstrap", "done", { messageFirstParagraph })
          : operationClosing("bootstrap", phase, {});

  return {
    subject,
    kicker,
    voice,
    voiceSource,
    statusWord: gatedStatusWord(
      "bootstrap",
      phase,
      plan !== undefined,
      latestMember.call.resultText !== undefined,
    ),
    ...(closing !== undefined ? { closing } : {}),
    steps,
    links: [],
    ...(targetHostnames[0] !== undefined ? { target: { hostname: targetHostnames[0] } } : {}),
    hasResult: plan !== undefined,
  };
}
