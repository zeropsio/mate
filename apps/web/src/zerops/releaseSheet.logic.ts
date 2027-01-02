/**
 * What a release's sheet says: its title and marks, the values production lacks, and the facts its
 * steps draw (`releaseProcessOf`) — HQ's steps of the release's rollout
 * (`ReleaseRollout.steps`).
 *
 * Pure: no DOM, no clock.
 */
import type { ProjectPress } from "@t3tools/client-runtime/data";
import type {
  FlowRelease,
  ReleaseCreation,
  ReleaseEntry,
  ReleaseOutcome,
  ReleaseReplaces,
  ReviewPress,
} from "@t3tools/client-runtime/zerops";
import { deployStand, knownRefusalWords, type HqJob } from "@t3tools/client-runtime/zerops/hq";
import type { HqZeropsAnswer } from "@t3tools/shared/hqOperationFailure";
import {
  releaseDoes,
  releaseLine,
  releaseMeter,
  type RolloutStep,
} from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { NextReleaseLinks } from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import type {
  ProcessPerson,
  ProcessPress,
  ReleaseProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";

import { NO_ANSWER_IN_TIME } from "@t3tools/client-runtime/data";
import {
  buildMissLines,
  containersChangeSaid,
  creationSaid,
  effectTense,
  isContainersChange,
  LINK_WORDS,
  notCarriedLines,
  owedSettingsSaid,
  settingsChangeSaid,
  PROCESS_PRESS_WORDS,
  PROCESS_STEP_WORDS,
  type EffectTense,
  type NamingWords,
  type SettingLine,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  RELEASE_CHECKING,
  effectsWithReasons,
  flowVerbLabel,
} from "@t3tools/client-runtime/zerops";
import { vaultWrittenAt, type VaultView, type VaultWrite } from "@t3tools/client-runtime/data";
import type { ValueGap } from "@t3tools/client-runtime/zerops/stageLacks";
import type { WayOut } from "@t3tools/client-runtime/zerops/flow";
import {
  managedKind,
  RUNTIME_WORDS,
  serviceKindWords,
  type VaultServiceKind,
} from "@t3tools/client-runtime/zerops";
import { problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { vaultUnreadWords } from "@t3tools/client-runtime/zerops/model";

import type { FixProblem } from "./fixRequest";
import { movedSinceRead } from "./releaseReviewRound.logic";
import { appVaultName, HIDDEN_READERS, holdsValue } from "./vaultWords";
import type { KeyRenewal } from "./renewDeployKey.logic";
import type { useReleaseServicePlan } from "./useReleaseServicePlan";

import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { ReleaseCodeTag } from "@t3tools/shared/hqRelease";
import type { RollbackPlanKey, RollbackPlanRead } from "@t3tools/client-runtime/data";

/** The service plan HQ answered for the release, as its reader hands it over. */
export type ReleaseSheetServicePlan = Extract<
  ReturnType<typeof useReleaseServicePlan>["view"],
  { readonly kind: "ready" }
>["plan"];

/** One of HQ's problems that holds the release back. */
export type ReleaseSheetProblem = Parameters<typeof problemsFix>[0][number];

/** A problem the sheet hands to a Mate to fix. */
export type ReleaseSheetFix = FixProblem;

/** What the sheet offers to fix: the fix HQ's problems name, else the verdict's own. */
export function releaseSheetFix(
  problems: ReadonlyArray<ReleaseSheetProblem> | undefined,
  verdictFix: ReturnType<typeof problemsFix>,
): ReturnType<typeof problemsFix> {
  return problemsFix(problems ?? []) ?? verdictFix;
}

/** Whether the service plan failed only because HQ gave no answer in time: asking again may. */
export const servicePlanUnanswered = (failure: string | undefined): boolean =>
  failure === NO_ANSWER_IN_TIME;

/**
 * Why the review of the release failed, for the sheet; `undefined` while it may still answer. One
 * nobody answered is asked again by itself, so it fails only once the wait for it `expired`.
 */
export function releasePlanFailure(
  view: ReturnType<typeof useReleaseServicePlan>["view"],
  expired: boolean,
): string | undefined {
  if (view.kind === "ready") return undefined;
  if (view.kind === "failed" && (view.unanswered !== true || expired)) return view.reason;
  return expired ? NO_ANSWER_IN_TIME : undefined;
}

/** Words with the names in them — a service, a version — set apart as code. */
export type Words = NamingWords;

/** What a release does to Production besides its deploys, as HQ records it (`Release.effects`). */
export type ReleaseSheetEffects = FlowRelease["effects"] | undefined;

type RecordedEffect = NonNullable<ReleaseSheetEffects>[number];

/** What HQ's plan of a release or a rollback says it does to Production, as far as a sheet says it. */
type EffectsPlan = Pick<
  ReleaseSheetServicePlan,
  "operations" | "containers" | "notCarried" | "byHand" | "leftByHand" | "stops"
> & {
  readonly vault?: Pick<ReleaseSheetServicePlan["vault"], "state" | "buildMisses">;
};

/** What a reviewed plan does to Production besides its deploys, in its release record's terms. */
function planEffects(plan: EffectsPlan | undefined): ReadonlyArray<RecordedEffect> | undefined {
  if (plan === undefined) return undefined;
  const effects = plan.operations.flatMap((operation): ReadonlyArray<RecordedEffect> => {
    if (operation.kind === "create") {
      const type = operation.settings.type;
      return [
        {
          kind: "create",
          service: operation.service,
          ...(typeof type === "string" ? { type } : {}),
        },
      ];
    }
    return operation.kind === "settings"
      ? [
          {
            kind: "settings",
            service: operation.service,
            changes: operation.changes,
            ...(operation.line === undefined ? {} : { line: operation.line }),
          },
        ]
      : [];
  });
  return effectsWithReasons(effects, plan.containers);
}

/**
 * What a pressed release does to Production besides its deploys, as its sheet says it: HQ's record
 * of it (`Release.effects`), else the plan this sheet pressed it with while that record is unread
 * (none of it said done); nothing for a release this sheet did not press, such as one reopened from
 * its door, whose plan it never held: the offer's plan is the next release's, never this one's.
 */
export function pressedEffects(input: {
  /** The release the sheet follows. */
  readonly tag: string;
  /** HQ's record of it; absent until read. */
  readonly recorded: ReleaseSheetEffects;
  /** The release this sheet pressed, and the plan it pressed it with. */
  readonly pressed?:
    | { readonly tag: string; readonly plan: ReleaseSheetServicePlan | undefined }
    | undefined;
}): ReleaseSheetEffects {
  if (input.recorded !== undefined) return input.recorded;
  return input.pressed?.tag === input.tag ? planEffects(input.pressed.plan) : undefined;
}

/**
 * A release's tags on its sheet once pressed: HQ's record of each (`Release.tags`), the Push tag
 * again presses on their way and the last one HQ refused, and whether the reader may press it.
 */
export interface ReleaseSheetTags {
  readonly recorded: ReadonlyArray<ReleaseCodeTag> | undefined;
  readonly pushing: ReadonlySet<string>;
  readonly refused: { readonly repo: string; readonly reason: string } | undefined;
  readonly mayPush: boolean;
  readonly onPushAgain: (repo: string) => void;
}

/** What a release's tag in one code repository says on its sheet, and whether it may be pushed again. */
export interface ReleaseTagLine {
  readonly key: string;
  readonly words: string;
  /** GitHub refused it or holds it no more: said as a failure. */
  readonly failed: boolean;
  /** The code repository a Push tag again pushes it in; absent where there is nothing to push. */
  readonly again?: string;
}

const short = (sha: string) => sha.slice(0, 7);
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * The release's tags on GitHub where they ask for a reader's eye, one line per code repository. A
 * tag GitHub holds as Mate does is what a release is assumed to leave, so it says nothing (Karel
 * 12-21): before the press only a push that may start workflows there is named — a Zerops
 * production's and a Git production's alike, from HQ's plan; HQ's review errs to
 * "may start" when unsure, so the line never says they will); once pressed (`tags`) a tag GitHub
 * refused, deleted or moved since says so and may be pushed again, the person's own Push tag again
 * says it is on its way, and a repository whose services carry different commits says it has no tag.
 */
export function releaseTagsSaid(
  input:
    | {
        readonly tag: string;
        readonly pushes:
          | ReadonlyArray<{
              readonly repo: string;
              readonly repository: string;
              readonly workflows: ReadonlyArray<string>;
            }>
          | undefined;
      }
    | {
        readonly tag: string;
        readonly tags: ReadonlyArray<ReleaseCodeTag> | undefined;
        /** The repositories whose Push tag again is on its way: said as pushing. */
        readonly pushing?: ReadonlySet<string>;
      },
): ReadonlyArray<ReleaseTagLine> {
  const { tag } = input;
  if ("pushes" in input)
    return (input.pushes ?? []).flatMap(({ repo, repository, workflows }) =>
      workflows.length === 0
        ? []
        : [
            {
              key: `tag:${repo}`,
              words: `Tagging ${tag} in ${repository} on GitHub may start ${listWords(workflows.map(fileName))}.`,
              failed: false,
            },
          ],
    );
  return (input.tags ?? []).flatMap(({ repo, sha, github }): ReadonlyArray<ReleaseTagLine> => {
    const key = `tag:${repo}`;
    if (sha === null)
      return [
        {
          key,
          words: `No tag in ${repo}: its services carry different commits.`,
          failed: false,
        },
      ];
    if (github === null) return [];
    const where = `${tag} on GitHub in ${github.fullName}`;
    const pushing = input.pushing?.has(repo) === true;
    if (pushing) return [{ key, words: `Tagging ${where}.`, failed: false }];
    switch (github.state) {
      case "pending":
      case "pushed":
        return [];
      case "refused":
        return [
          {
            key,
            words: `Not tagged ${where}${github.reason === null ? "." : `: ${sentence(github.reason)}`}`,
            failed: true,
            again: repo,
          },
        ];
      case "deleted":
        return [
          {
            key,
            words: `${tag} was deleted from ${github.fullName} on GitHub since the release.`,
            failed: true,
            again: repo,
          },
        ];
      case "moved":
        return [
          {
            key,
            words:
              github.reason === null
                ? `${tag} in ${github.fullName} on GitHub was moved off the released ${short(sha)}.`
                : `${tag} in ${github.fullName} on GitHub now points at ${short(github.reason)}, not the released ${short(sha)}.`,
            failed: true,
            again: repo,
          },
        ];
    }
  });
}

const sentence = (words: string) => (/[.!?]$/u.test(words) ? words : `${words}.`);

/**
 * One settings line's key: its service and the fields it says. HQ records a service's settings as two
 * effects where the release wrote some and left others as a person had set them.
 */
const settingLineKey = (
  kind: "containers" | "changes" | "owed",
  service: string,
  changes: ReadonlyArray<{ readonly field: string }>,
) => `${kind}:${service}:${changes.map(({ field }) => field).join(",")}`;

/** A service a release creates in Production, as its row draws it. */
export interface AddedService {
  readonly service: string;
  /** What it runs, short ("PostgreSQL 18"); none where that is not known. */
  readonly kind: string | undefined;
  /** What kind of service it is, for its mark; none where its type is not known. */
  readonly of: VaultServiceKind | undefined;
  /** How its creation went, as HQ says. */
  readonly tense: EffectTense;
  /** HQ's own words for what it costs, while the reader's plan of it is known. */
  readonly cost: string | undefined;
  /** All of it in one sentence, for whoever hears the row. */
  readonly says: string;
}

/** An app of its own, or what a service Zerops runs is (`managedKind`). */
const createdKind = (type: string): VaultServiceKind => {
  const word = type.replace(/^(?:alpine|ubuntu)\//u, "").split("@")[0] ?? "";
  return RUNTIME_WORDS[word] === undefined ? managedKind(word) : "app";
};

/** What a release does to Production besides its deploys (`releaseEffectsSaid`). */
export interface ReleaseEffects {
  readonly creates: ReadonlyArray<AddedService>;
  readonly lines: ReadonlyArray<SettingLine>;
}

/**
 * What a release does to Production besides its deploys, the same before its press as while it goes
 * out and after: each service it creates, by what it runs, a row of its own (`creates`); then a line
 * per change of settings. Where the number of a service's containers turns, it says both, and why
 * where it is one. Then each other setting it changes on a service Production runs. Before the press
 * they are HQ's review's (`plan`), each creation with what it costs and then what the setup changed
 * that the release leaves as Production runs it, and why; once pressed, what the release records
 * (`effects`), each said as HQ says it went: to come, done or failed, whatever the release's own
 * standing. Nothing where neither is known. An effect of a kind this build does not know is left
 * unsaid.
 */
export function releaseEffectsSaid(
  input:
    | { readonly plan: EffectsPlan | undefined; readonly tag?: string }
    | {
        readonly effects: ReadonlyArray<RecordedEffect> | undefined;
        /** The plan it was pressed with, where this reader pressed it: what each addition costs. */
        readonly plan?: EffectsPlan | undefined;
        /** Its version, while what it puts there is still to come. */
        readonly tag?: string;
      },
): ReleaseEffects {
  const { plan } = input;
  const effects = "effects" in input ? input.effects : planEffects(plan);
  const costOf = (service: string) => {
    const creation = plan?.operations.find(
      (operation) => operation.kind === "create" && operation.service === service,
    );
    return creation?.kind === "create" ? creation.cost : undefined;
  };
  const creates = (effects ?? []).flatMap((effect): ReadonlyArray<AddedService> => {
    if (effect.kind !== "create") return [];
    const cost = costOf(effect.service);
    const kind = effect.type === undefined ? undefined : serviceKindWords(effect.type);
    const created = creationSaid(effect.service, kind, effect.state);
    return [
      {
        service: effect.service,
        kind,
        of: effect.type === undefined ? undefined : createdKind(effect.type),
        tense: effectTense(effect.state),
        cost,
        says: cost === undefined ? `${created}.` : `${created}. ${sentence(cost)}`,
      },
    ];
  });
  const tag = "tag" in input ? input.tag : undefined;
  const replacements = tag === undefined ? [] : (plan?.byHand ?? []);
  const left = tag === undefined ? [] : (plan?.leftByHand ?? []);
  const stops = tag === undefined ? [] : (plan?.stops ?? []);
  const lines = [
    ...stops.map((service) => ({
      key: `stops-${service}`,
      words: `This release stops ${service}.`,
    })),
    ...replacements.map(({ service, serviceId }) => ({
      key: `replace-${serviceId}`,
      words: `${service} runs a version put there by hand. This release replaces it with ${tag}.`,
    })),
    ...left.map((service) => ({
      key: `kept-${service}`,
      words: `This release leaves ${service} on the version put there by hand.`,
    })),
    ...(effects ?? []).flatMap((effect): ReadonlyArray<SettingLine> => {
      if (effect.kind !== "settings" || effect.changes === undefined) return [];
      const { line } = effect;
      const containers = line === undefined ? [] : effect.changes.filter(isContainersChange);
      const others = effect.changes.filter((change) => !containers.includes(change));
      const fresh = others.filter((change) => change.owed !== true);
      const owed = others.filter((change) => change.owed === true);
      return [
        ...(line !== undefined && containers.length > 0
          ? [
              {
                key: settingLineKey("containers", effect.service, containers),
                words: containersChangeSaid(effect.service, containers, {
                  line,
                  because: effect.because,
                  state: effect.state,
                }),
              },
            ]
          : []),
        ...(fresh.length > 0
          ? [
              {
                key: settingLineKey("changes", effect.service, fresh),
                words: `${settingsChangeSaid(effect.service, fresh, effect.state)}.`,
              },
            ]
          : []),
        ...(owed.length > 0
          ? [
              {
                key: settingLineKey("owed", effect.service, owed),
                words: `${owedSettingsSaid(effect.service, owed, effect.state)}.`,
              },
            ]
          : []),
      ];
    }),
    ...notCarriedLines(plan?.notCarried ?? []),
    ...buildMissLines(plan?.vault?.buildMisses ?? []),
  ];
  return { creates, lines };
}

/**
 * The rollback whose plan its sheet asks HQ for: the one it offers a press for, none once it is
 * pressed, followed or not the reader's to make. The press carries the plan's basis, so a refused
 * one reads it anew before another.
 */
export function rollbackPlanAsked(input: {
  readonly rollback: Omit<RollbackPlanKey, "orgId"> & { readonly orgId: string | null };
  readonly allowed: boolean | undefined;
  readonly pressed: boolean;
  readonly followed: string | undefined;
}): RollbackPlanKey | null {
  const { orgId, ...rollback } = input.rollback;
  return orgId !== null && input.allowed === true && !input.pressed && input.followed === undefined
    ? { orgId, ...rollback }
    : null;
}

/** Why a roll back leaves a service as it is: its plan's, or HQ's own words once it is followed. */
export function rollbackLeaves(
  service: string,
  plan: { readonly leftByHand?: ReadonlyArray<string> | undefined } | undefined,
  row: Pick<FlowRelease, "parts"> | undefined,
): string | undefined {
  if (plan !== undefined)
    return plan.leftByHand?.includes(service) ? "keeps the version set by hand" : undefined;
  const left = row?.parts.find((part) => part.service === service && part.word === "left_out");
  return left?.why?.replace(/\.$/u, "");
}

export function rollbackEffectsSaid(read: RollbackPlanRead, entries?: ReadonlyArray<ReleaseEntry>) {
  const plan = read.state === "known" ? read.plan : undefined;
  const effects = releaseEffectsSaid({ plan });
  const stops = (plan?.stops ?? []).map((service) => ({
    key: `stops-${service}`,
    words: `Roll back stops ${service}.`,
  }));
  const kept = (plan?.leftByHand ?? []).map((service) => ({
    key: `kept-${service}`,
    words: `Roll back leaves ${service} on the version put there by hand.`,
  }));
  return {
    ...effects,
    lines: [...stops, ...effects.lines, ...kept],
    entries: entries?.filter(({ service }) => !plan?.leftByHand?.includes(service)),
    plan,
    held: plan?.basis === undefined,
    failure:
      read.state === "reading" || plan?.basis !== undefined
        ? undefined
        : rollbackRefusal({
            problems: read.state === "failed" ? read.fault?.problems : undefined,
            reason:
              (read.state === "failed" && read.fault?.reason !== undefined
                ? knownRefusalWords({ code: "conflict", reason: read.fault.reason })
                : undefined) ?? "Can't read what it would change.",
          }),
  };
}

export function rollbackRefusal(answer: {
  readonly reason: string;
  readonly problems?: ReadonlyArray<ReleaseSheetProblem> | undefined;
}) {
  const missing = answer.problems?.flatMap(({ code, where }) =>
    code === "release_rollback_service_missing" && where.service !== undefined
      ? [where.service]
      : [],
  );
  return missing?.length
    ? `A release creates ${listWords(missing)}. Then roll back again.`
    : answer.reason;
}

/** The services a plan deploys to, in HQ's order. */
function planDeploys(plan: ReleaseSheetServicePlan | undefined): ReadonlyArray<string> {
  return plan === undefined
    ? []
    : plan.operations.flatMap((operation) =>
        operation.kind === "deploy" ? [operation.service] : [],
      );
}

/** One production service's deploy of the release, as HQ's job of it stands. */
interface ReleaseDeployProgress extends Pick<HqJob, "state" | "verifiedVersionId"> {
  readonly service: string;
  /** HQ's words for how it ended: the platform's message, or HQ's refusal. */
  readonly reason: string | undefined;
  /** Why HQ would not use production's deploy key, where that stopped it. */
  readonly deployKey?: ReleaseCreation["deployKey"];
  /** When HQ began it; `undefined` for one only the press's answer has said so far. */
  readonly at: string | undefined;
  readonly endedAt: string | null;
  /** The platform's handles of what HQ started for it, once it started something. */
  readonly processId?: string | null | undefined;
  readonly appVersionId?: string | null | undefined;
  /** HQ's id of its deploy job; `undefined` for one only the press's answer has said so far. */
  readonly job?: string | undefined;
  /** Zerops' own answer to one of its asks, where HQ kept one (`HqNavigationJob.zerops`). */
  readonly zerops?: HqZeropsAnswer | undefined;
  /** The Zerops service it deploys, by its id, where the platform listing names it. */
  readonly serviceId?: string | undefined;
}

/** What HQ does in production for the release, as its jobs there stand. */
export interface ReleaseProgress {
  readonly creation: ReleaseCreation | undefined;
  readonly deploys: ReadonlyArray<ReleaseDeployProgress>;
}

export type { KeyRenewal };

/**
 * HQ's words for the production under review, saying Production where HQ leads a sentence with its
 * own name for the environment ("acme-production's deploy token…"): the person knows it as
 * Production. Told by the environment's own name, at a sentence's start, never by its shape.
 */
export function inProductionWords(words: string, environmentName: string | undefined): string {
  if (environmentName === undefined || environmentName === "") return words;
  let said = "";
  let from = 0;
  for (;;) {
    const at = words.indexOf(environmentName, from);
    if (at === -1) return said + words.slice(from);
    const after = words.slice(at + environmentName.length);
    const leads =
      at === 0 || words.slice(0, at).endsWith(": ") || words.slice(0, at).endsWith("; ");
    const named = leads && (after.startsWith("'s ") || after.startsWith(" "));
    said += words.slice(from, at) + (named ? "Production" : environmentName);
    from = at + environmentName.length;
  }
}

/**
 * What stopped the release in production, as the job that stopped it says (its creation that failed,
 * else a deploy that failed or was refused): HQ's words, and `deployKey` where production's deploy key
 * stopped it, when releasing again changes nothing and renewing the key does. None where none.
 */
export function releaseStopReason(progress: ReleaseProgress | undefined) {
  if (progress === undefined) return undefined;
  const deploy = progress.deploys.find((job) => {
    const stand = deployStand(job);
    return stand === "failed" || stand === "refused";
  });
  const job =
    progress.creation?.state === "failed" || progress.creation?.state === "not-known"
      ? progress.creation
      : deploy;
  return job === undefined
    ? undefined
    : { reason: job.reason, deployKey: job.deployKey, service: deploy?.service };
}

/** Why a release stopped: HQ's word on the release, else the stopped job's own, else that it did. */
export function releaseStoppedWords(
  outcome: ReleaseOutcome,
  progress: ReleaseProgress | undefined,
): string | undefined {
  const job = releaseStopReason(progress)?.reason;
  if (outcome.kind === "stalled") return outcome.error ?? job;
  return outcome.kind === "failed" ? (outcome.error ?? job ?? outcome.detail) : job;
}

/**
 * HQ's note on what it asked for at the press, as the sheet says it: where it repeats the reason
 * already standing on the step that stopped ("HQ could not stop mail: <the same sentence>"), the
 * sentence is said once, there, and the note says "for the same reason".
 */
export function releaseNoteSaid(input: {
  readonly note: string | undefined;
  /** HQ's reason on the step that stopped (`releaseStopReason`). */
  readonly stopped: string | undefined;
  /** The step no longer says that reason (its key is renewed): the note names no reason then. */
  readonly reasonGone?: boolean | undefined;
  readonly environmentName: string | undefined;
}): string | undefined {
  if (input.note === undefined) return undefined;
  const same = input.stopped?.replace(/\.$/u, "").trim();
  const once =
    same === undefined || same === ""
      ? input.note
      : input.note.split(`: ${same}`).join(input.reasonGone === true ? "" : " for the same reason");
  const left = once === same || once === `${same ?? ""}.` ? "" : once;
  return left.trim() === "" ? undefined : inProductionWords(left, input.environmentName);
}

/** Where the person's write of a value production lacks stands. */
export type ReleaseValueWrite =
  | { readonly kind: "none" }
  | { readonly kind: "saving" }
  /** `empty`: the person said it stays empty. */
  | { readonly kind: "saved"; readonly empty?: true }
  /** Somebody gave it a value meanwhile: it is there, and what the person typed was not saved. */
  | { readonly kind: "given"; readonly words: string }
  | { readonly kind: "failed"; readonly words: string };

/** A value the release reads that production's vault lacks, as its step stands. */
export interface ReleaseValueStep {
  readonly id: string;
  readonly key: string;
  /** The service whose vault it goes in; `null` for production's Shared vault. */
  readonly holder: string | null;
  /** The services of the release that read it. */
  readonly readers: ReadonlyArray<string>;
  readonly write: ReleaseValueWrite;
}

/** One gap's write, kept with the gap: HQ stops naming it once the vault holds the value. */
export interface ValueWriteHeld {
  readonly gap: ValueGap;
  readonly write: ReleaseValueWrite;
}
const NOT_WRITTEN: ReleaseValueWrite = { kind: "none" };

/** Whether its place holds a value by now, whoever gave it, or it was left empty: nothing waits on it. */
export const valueStands = (write: ReleaseValueWrite) =>
  write.kind === "saved" || write.kind === "given";

/** The values a place lacks, by key; one that stands stays said once its vault holds it. */
export function valueStepsOf(
  gaps: ReadonlyArray<ValueGap>,
  writes: ReadonlyMap<string, ValueWriteHeld>,
): ReadonlyArray<ReleaseValueStep> {
  const lacking = new Map(gaps.map((gap) => [gap.id, gap]));
  for (const [id, { gap, write }] of writes)
    if (valueStands(write) && !lacking.has(id)) lacking.set(id, gap);
  return [...lacking.values()]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map(({ id, key, holder, readers }) => ({
      id,
      key,
      holder,
      readers,
      write: writes.get(id)?.write ?? NOT_WRITTEN,
    }));
}

/**
 * The one write that fills a gap: over the empty variable its vault holds under that key, else an
 * add. HQ names a key held empty as lacking, and Zerops refuses to add a key twice. Nothing is
 * written (`stands`) where somebody gave it a value meanwhile (`given`), in that vault or in
 * Shared, which one of the app's own would hide from it. One left empty is only ever added: this
 * read of a row that is there may be older than the value somebody gave it.
 */
export function valueWriteOf(
  view: VaultView,
  gap: ValueGap,
  value: string,
  sensitive: boolean,
):
  | Extract<VaultWrite, { kind: "add" | "update" }>
  | { readonly kind: "stands"; readonly given: boolean } {
  const rowIn = (scope: string) =>
    view.scopes
      .find(({ id }) => id === scope)
      ?.values.find(({ key }) => key.toUpperCase() === gap.key.toUpperCase());
  const held = rowIn(gap.scope);
  // Read by the app itself, not only by another through its name; a row of the app's own, empty
  // too, is what it reads instead.
  const readsShared = held === undefined && gap.holder !== null && gap.readers.includes(gap.holder);
  if (holdsValue(held ?? null) || (readsShared && holdsValue(rowIn("shared") ?? null)))
    return { kind: "stands", given: true };
  if (held === undefined) return { kind: "add", key: gap.key, value, sensitive };
  if (value === "") return { kind: "stands", given: false };
  return {
    kind: "update",
    id: held.id,
    key: held.key,
    value,
    sensitive: held.sensitive || sensitive,
    from: vaultWrittenAt(held),
  };
}

/** Why a typed value was not written: the place has one by now (`valueWriteOf`). */
export const givenMeanwhile = (key: string) =>
  `Somebody gave ${key} a value meanwhile, so yours was not saved`;

/** The values the release still waits on: lacking, or written and not taken yet. */
export const valuesLacking = (steps: ReadonlyArray<ReleaseValueStep>) =>
  steps.filter((step) => !valueStands(step.write));

/**
 * What the sheet says where HQ could not tell what production's vault lacks (the review's `vault`,
 * `unknown`): nobody is asked to type a value it may hold. `undefined` where there is nothing to
 * say, as before the first release, which has no production to read.
 */
export function vaultUnreadLine(why: string | undefined): string | undefined {
  if (why === "variables")
    return `${vaultUnreadWords("Production")}, so this release may miss a value`;
  if (why === "code") return "Which values this release needs could not be read";
  return undefined;
}

/** Why the release waits on them: "Add AUTH_SECRET first"; past two, how many. */
export function valuesHoldWords(lacking: ReadonlyArray<ReleaseValueStep>): string {
  const keys = lacking.map((step) => step.key);
  return keys.length > 2
    ? `Add ${String(keys.length)} values first`
    : `Add ${listWords(keys)} first`;
}

/** The release of a press whose answer never came, once HQ lists it (`ReviewPress.unconfirmed`). */
export const confirmedRelease = (
  press: ReviewPress,
  releases: ReadonlyArray<{ readonly tag: string }>,
  inFlight: string | undefined,
): string | undefined =>
  press.kind === "refused" &&
  press.unconfirmed !== undefined &&
  (inFlight === press.unconfirmed || releases.some(({ tag }) => tag === press.unconfirmed))
    ? press.unconfirmed
    : undefined;

/** The slide and the press both require the review on screen. */
export type ReleasePressState =
  | { readonly kind: "ready" }
  /** A release of this review is on its way: no other is sent. */
  | { readonly kind: "on-its-way" }
  | { readonly kind: "held"; readonly why: string };

export function releasePressState(input: {
  /** A release of this review is on its way. */
  readonly running: boolean;
  /** Its candidate's review, HQ's plan or production's vault is still read. */
  readonly reading: boolean;
  readonly gate: { readonly allowed: true } | { readonly allowed: false; readonly reason: string };
  /** What is wrong with the version it would tag. */
  readonly versionError: string | undefined;
  /** The values production's vault lacks for it (`valuesLacking`). */
  readonly lacking: ReadonlyArray<ReleaseValueStep>;
}): ReleasePressState {
  if (input.running) return { kind: "on-its-way" };
  if (input.versionError !== undefined) return { kind: "held", why: input.versionError };
  if (input.reading) return { kind: "held", why: RELEASE_CHECKING };
  if (!input.gate.allowed) return { kind: "held", why: input.gate.reason };
  if (input.lacking.length > 0) return { kind: "held", why: valuesHoldWords(input.lacking) };
  return { kind: "ready" };
}

/** The words of a value's row that name no value: its field, its presses. */
export const RELEASE_VALUE_WORDS = {
  field: "Paste a value",
  generate: "Generate",
  /** In Save's place while nothing is typed: the app works without it, and it is asked no more. */
  leaveEmpty: "Leave empty",
  hidden: `Hidden · ${HIDDEN_READERS}`,
  plain: "Not hidden · your Mate reads it too",
  /** Under the field while it is not hidden: who reads what the press saves. */
  open: "Anyone in this project can read it",
} as const;

/**
 * A value's row in words: after its key (`vault`) the vault it goes in, by the vault's own name,
 * and who else reads it there; under the key (`tip`) the same as a sentence; that it is there
 * (`said`); its press; and Zerops' own words where the write failed.
 */
export function valueRowWords(
  step: ReleaseValueStep,
  placeName = "production",
): {
  readonly vault: string;
  readonly tip: string;
  readonly said?: string;
  readonly save: string;
  readonly failed?: string;
} {
  const place =
    step.holder === null ? `${placeName}'s vault` : `${step.holder}'s vault in ${placeName}`;
  const name = appVaultName(step.holder);
  // One service's own vault can feed another; the Shared vault feeds every app by its name.
  const others =
    step.holder === null ? [] : step.readers.filter((reader) => reader !== step.holder);
  const vault =
    others.length === 0
      ? name
      : `${name}, ${listWords(others)} ${oneOrMany(others.length, "reads", "read")} it too`;
  if (step.write.kind === "saved")
    return {
      vault,
      tip: `In ${place}.`,
      said: step.write.empty === true ? "Left empty" : "Added",
      save: "Save",
    };
  if (step.write.kind === "given")
    return { vault, tip: `In ${place}.`, save: "Save", failed: step.write.words };
  const reads = `${listWords(step.readers)} ${oneOrMany(step.readers.length, "reads", "read")} it`;
  const tip = `${reads}. Saved in ${place}.`;
  return step.write.kind === "failed"
    ? { vault, tip, save: "Try again", failed: step.write.words.replace(/\.$/u, "") }
    : { vault, tip, save: "Save" };
}

/** The keys the release's press added to production's vault first: its first step says them. */
export const valuesAdded = (steps: ReadonlyArray<ReleaseValueStep>): ReadonlyArray<string> =>
  steps.flatMap(({ key, write }) => (write.kind === "saved" && write.empty !== true ? [key] : []));

/** The services a release deploys to: HQ's plan, else the services it moves. */
export function releasePlanned(
  plan: ReleaseSheetServicePlan | undefined,
  services: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const deploys = planDeploys(plan);
  return deploys.length > 0 ? deploys : services;
}

/**
 * The release as its sheet's steps read it: offered, on its way, live or stopped, who
 * pressed it, and HQ's steps of it in production (`ReleaseRollout.steps`); a step that failed
 * says why in HQ's words.
 */
export function releaseProcessOf(input: {
  readonly tag: string;
  readonly outcome: ReleaseOutcome;
  readonly replaces: ReleaseReplaces;
  readonly steps: ReadonlyArray<RolloutStep>;
  /** Where production is opened (`ReleaseProcess.frontDoor`). */
  readonly frontDoor?: ReleaseProcess["frontDoor"];
  readonly released: { readonly by: ProcessPerson; readonly at: string } | undefined;
  readonly mayRelease: boolean;
  /** Who may release, where the reader may not (`PROCESS_STEP.releaser`). */
  readonly releaser?: string | undefined;
  /** A roll back: its first step is named so. */
  readonly rollback?: boolean | undefined;
  /**
   * What the reader may press on its failed step: the step is theirs where one of them acts
   * (`ReleaseProcess.failedYours`); the log alone only reads, and leaves it nobody's.
   */
  readonly failedPresses: ReadonlyArray<ProcessPress>;
  readonly creation?: ReleaseCreation | undefined;
  /** Why it stopped: HQ's reason on what failed, else the release's own. */
  readonly why: string | undefined;
  /** HQ's cause of the failed job its steps draw (`ReleaseProcess.finding`). */
  readonly finding?: string | undefined;
  /** The keys added to production's vault for it (`valuesAdded`). */
  readonly added?: ReadonlyArray<string> | undefined;
}): ReleaseProcess {
  const { outcome } = input;
  const at =
    outcome.kind === "offered"
      ? "ready"
      : outcome.kind === "releasing"
        ? "running"
        : wentOut(outcome)
          ? "live"
          : "failed";
  const unknown =
    (outcome.kind === "stalled" && outcome.unknown === true) ||
    (at === "failed" && input.creation?.state === "not-known");
  const missed = outcome.kind === "failed" || outcome.kind === "stalled" ? outcome.git : undefined;
  return {
    process: "release",
    tag: input.tag,
    // Its deploy names the version it moves to only once pressed: before, that number is no fact.
    ...(input.replaces.kind === "release" && at !== "ready" ? { from: input.replaces.tag } : {}),
    at,
    ...(unknown ? { unknown: true as const } : {}),
    ...(missed === undefined ? {} : { missed }),
    ...(at === "ready" || input.released === undefined ? {} : { released: input.released }),
    mayRelease: input.mayRelease,
    ...(input.releaser === undefined ? {} : { releaser: input.releaser }),
    ...(input.rollback === true ? { rollback: true } : {}),
    steps: input.steps,
    ...(input.frontDoor === undefined ? {} : { frontDoor: input.frontDoor }),
    ...(input.why === undefined ? {} : { cause: input.why }),
    ...(input.finding === undefined ? {} : { finding: input.finding }),
    ...(input.failedPresses.length === 0
      ? {}
      : input.failedPresses.some(({ act }) => act !== "open-log")
        ? { failedYours: true }
        : { failedReads: input.failedPresses }),
    ...(input.added === undefined || input.added.length === 0 ? {} : { added: input.added }),
  };
}

/**
 * A release or a roll back on its way, said in the room it was slid in: what it does now (`busy`
 * until HQ takes its first step), how long it has run, and its steps as the parts of its line.
 */
export function releaseRun(input: {
  readonly steps: ReadonlyArray<RolloutStep>;
  /** How long it has run, on its clock; none where nobody knows when it began. */
  readonly ran: string | undefined;
  readonly busy: string;
}): {
  readonly words: string;
  readonly beside?: string;
  readonly at?: number;
  readonly parts?: number;
} {
  const meter = releaseMeter(input.steps);
  return {
    words: releaseDoes(input.steps) ?? input.busy,
    ...(input.ran === undefined ? {} : { beside: input.ran }),
    ...(meter === null ? {} : releaseLine(meter)),
  };
}

/** It went out: live, or live and since followed by a newer release. */
const wentOut = (outcome: ReleaseOutcome) =>
  outcome.kind === "released" || outcome.kind === "superseded";

/**
 * Whether a sheet says its parts that run a version no release made (`UNTOLD_WORDS`): while it is offered or on its
 * way, where what it puts there is still to come. Once it went out, failed or stalled, it says
 * nothing of them: what a part runs now is no word on what that release did there.
 */
export const untoldSaid = (outcome: ReleaseOutcome["kind"]): boolean =>
  outcome === "offered" || outcome === "releasing";

/** The release sheet's own words: its title and its folds' names. */
export const RELEASE_SHEET_WORDS = {
  /**
   * The sheet's title: a release by the version it makes, the one its slide names, in the same
   * words before the press and after it. A roll back by the version production goes back to, said
   * done once production runs it. While that is not read, what it is.
   */
  title: (kind: "release" | "rollback", tag?: string, outcome?: ReleaseOutcome) =>
    kind === "release"
      ? LINK_WORDS.release(tag)
      : tag === undefined
        ? "Roll back"
        : outcome !== undefined && wentOut(outcome)
          ? `Rolled back to ${tag}`
          : `Roll back to ${tag}`,
  /** Nothing to release: what Production runs, where it is read; it has no version of its own. */
  nothing: (runs: string | undefined) =>
    runs === undefined ? "Nothing new to release" : `Production runs ${runs}`,
  /** Its changes' list: what goes out, said past once it went out. */
  whatGoesOut: (outcome: ReleaseOutcome) => (wentOut(outcome) ? "What went out" : "What goes out"),
  /** Its code: each repository's commit it takes, the commits a roll back goes back to. */
  where: "Code",
  /** Beside the press, the version it tags: the field that names another. */
  anotherVersion: "Change version number",
  /** On a live release: the sheet of the roll back to the release before it. */
  rollBackPress: "Roll back…",
  /**
   * A roll back's list of what production runs that it takes off: said as it would be where the
   * reader may not roll back, and past once it went back.
   */
  leaves: (outcome: ReleaseOutcome, may: boolean) =>
    wentOut(outcome) ? "Left production" : may ? "Leaves production" : "Would leave production",
  /** A roll back's list of what it brings back, past once it went back. */
  comesBack: (outcome: ReleaseOutcome) => (wentOut(outcome) ? "Came back" : "Comes back"),
  /**
   * Once a roll back went out: the version it was saved as, and that the changes it took off
   * production are still on `main`, so the next release carries them again.
   */
  savedAs: (tag: string, left: ReadonlyArray<number>) => {
    const named = listWords(left.map((number) => `#${String(number)}`));
    return left.length === 0
      ? `Saved as ${tag}.`
      : `Saved as ${tag}. ${named} ${oneOrMany(left.length, "goes", "go")} out again with the next release.`;
  },
} as const;

/** What a production release that failed asks the reader's Mate: where it failed, and why. */
export const releaseFailureFix = (
  tag: string,
  service: string | undefined,
  reason: string | undefined,
): FixProblem => ({
  what: `Production's release ${tag} failed${service === undefined ? "" : ` at ${service}`}.`,
  ...(reason === undefined ? {} : { error: reason }),
  ask: "Find out why, fix it, and release again.",
});

/** What Run again says it does, on a release's failed step. */
const RUN_AGAIN_TIP = "Builds and deploys the same commit again.";

/**
 * A failed deploy's way out (`failedDeployWayOut`) as the presses of the step that failed, on a
 * release's sheet and a Put live's alike: Run again says Running again… and holds while asked;
 * Renew key stands where the key's state is said, never on the step.
 */
export function wayOutStepPresses(
  wayOut: WayOut,
  input: {
    /** *Run again*, asked and not yet answered where `running`. */
    readonly runAgain: { readonly running: boolean } | undefined;
    /** The reader's own Mate asked to fix it. */
    readonly fixer: string | undefined;
    /** The release offered next where the stop's go-on press reviews it (`stoppedPressOf`). */
    readonly next?: string | undefined;
  },
): ReadonlyArray<ProcessPress> {
  return wayOut.presses.flatMap(({ act, look }): ReadonlyArray<ProcessPress> => {
    switch (act) {
      case "run-again":
        return input.runAgain === undefined
          ? []
          : [
              {
                act: "run-again",
                label: flowVerbLabel("redeploy", input.runAgain.running),
                tip: RUN_AGAIN_TIP,
                look,
                disabled: input.runAgain.running,
              },
            ];
      case "ask-to-fix":
        return input.fixer === undefined
          ? []
          : [{ act: "ask-to-fix", ...PROCESS_PRESS_WORDS.askToFix(input.fixer), look }];
      case "open-log":
        return [{ act: "open-log", ...PROCESS_PRESS_WORDS.openLog, look }];
      case "release-again":
        return [{ act: "release-again", ...PROCESS_PRESS_WORDS.releaseAgain, look }];
      case "review-next":
        return input.next === undefined
          ? []
          : [{ act: "release-again", ...PROCESS_PRESS_WORDS.reviewNext(input.next), look }];
      case "renew-key":
        return [];
    }
  });
}

/** The quiet press on a stopped release that copies what support needs (`releaseSupportDetails`). */
export const SUPPORT_DETAILS_WORDS = {
  copy: "Copy details",
  copied: "Copied",
  failed: "Could not copy",
} as const;

/** What a stopped release's details say for support, each fact as HQ and Zerops recorded it. */
export interface ReleaseSupportFacts {
  /** The project, by its name; `undefined` while not read. */
  readonly project: string | undefined;
  /** Production as HQ names it; `undefined` while not read. */
  readonly environment: string | undefined;
  /** Production's Zerops project, by its id. */
  readonly zeropsProject: string | undefined;
  readonly tag: string;
  /** The step it stopped at, by HQ's name of it (`ReleaseStep.name`). */
  readonly step: RolloutStep["name"] | undefined;
  /** HQ's words for why. */
  readonly reason: string | undefined;
  /** HQ's id of the release's rollout in production; `null` for one with none. */
  readonly rollout: string | null | undefined;
  /** The service its stopped step names, where it names one. */
  readonly service: string | undefined;
  /** Its deploys in production, as the steps read them (`ReleaseProgress.deploys`). */
  readonly deploys: ReadonlyArray<ReleaseDeployProgress>;
  /** When the release was pressed, as recorded (ISO 8601). */
  readonly startedAt: string | undefined;
}

/** A recorded moment in UTC ISO 8601, as support reads logs; the text as given where it is no time. */
const utc = (at: string): string => {
  const ms = Date.parse(at);
  return Number.isNaN(ms) ? at : new Date(ms).toISOString();
};

/** A string field of Zerops' kept `error` object, printed and never decided on. */
const errorField = (error: unknown, key: "code" | "message"): string | undefined => {
  if (typeof error !== "object" || error === null) return undefined;
  const value: unknown = Reflect.get(error, key);
  return typeof value === "string" && value !== "" ? value : undefined;
};

/** A string field of Zerops' kept `request`, printed and never decided on. */
const requestField = (request: unknown, key: "method" | "path"): string | undefined =>
  typeof request === "object" && request !== null && typeof Reflect.get(request, key) === "string"
    ? (Reflect.get(request, key) as string)
    : undefined;

/**
 * The plain text a person copies of a stopped release, for support: where it went, the step it
 * stopped at and why in HQ's words, Zerops' own answer where HQ kept one, the ids HQ and Zerops
 * hold of it, and when it started and ended in UTC. A fact not recorded is left out, never said as
 * empty. It names no value of any vault: none reaches the sheet.
 */
export function releaseSupportDetails(facts: ReleaseSupportFacts): string {
  // The deploy that stopped it: one that ended without going live, of the step's service.
  const deploy = facts.deploys.find((each) => {
    if (facts.service !== undefined && each.service !== facts.service) return false;
    const stand = deployStand(each);
    return stand === "failed" || stand === "refused" || stand === "unknown";
  });
  const answer = deploy?.zerops;
  const code = errorField(answer?.error, "code");
  const message = errorField(answer?.error, "message") ?? answer?.words ?? undefined;
  const status = typeof answer?.status === "number" ? String(answer.status) : undefined;
  const method = requestField(answer?.request, "method");
  const path = requestField(answer?.request, "path");
  const step =
    facts.step === undefined
      ? undefined
      : facts.step === "live"
        ? "Live"
        : PROCESS_STEP_WORDS.rolloutStep(facts.step, "next");
  const lines: ReadonlyArray<readonly [string, string | undefined]> = [
    ["Project", facts.project],
    ["Environment", facts.environment],
    ["Service", deploy?.service],
    ["Zerops project", facts.zeropsProject],
    ["Zerops service", deploy?.serviceId],
    ["Release", facts.tag],
    ["Stopped at", step],
    ["Reason", facts.reason],
    [
      "Zerops answered",
      answer === undefined
        ? undefined
        : [[status, code].filter((part) => part !== undefined).join(" "), message]
            .filter((part) => part !== undefined && part !== "")
            .join(": ") || undefined,
    ],
    [
      "Zerops request",
      method === undefined || path === undefined ? undefined : `${method} ${path}`,
    ],
    ["Rollout", facts.rollout ?? undefined],
    ["Deploy", deploy?.job],
    ["Zerops app version", deploy?.appVersionId ?? undefined],
    ["Zerops process", deploy?.processId ?? undefined],
    ["Started", facts.startedAt === undefined ? undefined : utc(facts.startedAt)],
    ["Ended", deploy?.endedAt == null ? undefined : utc(deploy.endedAt)],
  ];
  return lines
    .flatMap(([label, value]) =>
      value === undefined || value.trim() === "" ? [] : [`${label}: ${value}`],
    )
    .join("\n");
}

/** What a release's or a roll back's sheet offers besides its press (`releaseReview`, `rollbackReview`). */
export interface ReleaseSheetOffers {
  /** Its steps: none for a roll back the reader may not make, since none of them would run. */
  readonly steps: boolean;
  /**
   * Beside the press, the version it tags: `another` offers another number, `field` types it.
   * None once pressed: the version is the one on its way.
   */
  readonly version: "another" | "field" | null;
  /** Under a live release: Roll back…, to the release before it. */
  readonly rollBackOffer: boolean;
  /**
   * Beside a press HQ refused because what goes out moved since it was read (`movedSinceRead`):
   * Review again, which reads it again and reviews it.
   */
  readonly reviewAgain: boolean;
}

/**
 * A stopped release's press where the reader may go on: the review HQ offers this reader next,
 * the Merged gate's `next` that the app bar and Needs you name too, said `Review vX` where it
 * carries what the stopped one did not (`offersMoreThan`) and `Release again` where it is the same;
 * `Release again` for the reader who pressed it, whatever is offered. None while it has not
 * stopped, or where nothing is offered to a reader who did not press it.
 */
export function stoppedPressOf(input: {
  readonly outcome: ReleaseOutcome["kind"];
  /** The reader pressed the release that stopped. */
  readonly theirs: boolean;
  /** The release HQ offers this reader next, and whether it carries more than the stopped one. */
  readonly next: { readonly tag: string; readonly more: boolean } | undefined;
}):
  | { readonly kind: "review-next"; readonly tag: string }
  | { readonly kind: "release-again" }
  | undefined {
  const stopped = input.outcome === "failed" || input.outcome === "stalled";
  if (!stopped || (!input.theirs && input.next === undefined)) return undefined;
  return input.next?.more === true
    ? { kind: "review-next", tag: input.next.tag }
    : { kind: "release-again" };
}

export function releaseSheetOffers(input: {
  readonly kind: "release" | "rollback";
  readonly outcome: ReleaseOutcome["kind"];
  readonly press: ReviewPress["kind"];
  /** HQ's rule for this reader: `false` where it refuses them, `undefined` while it has not said. */
  readonly allowed: boolean | undefined;
  /**
   * The version it tags, where the sheet names one: whether the person opened its field, and
   * whether what the field holds is refused.
   */
  readonly version?: { readonly changing: boolean; readonly invalid: boolean } | undefined;
  /** The earlier release production may go back to (`rollBackTarget`), where there is one. */
  readonly rollBackTo?: string | undefined;
  /** HQ's code for the refused press (`candidate_moved`), where it named one. */
  readonly refusal?: string | undefined;
}): ReleaseSheetOffers {
  const pressed = input.press === "running" || input.press === "done";
  const unpressedOffer = input.outcome === "offered" && !pressed;
  const refusedRollback = input.kind === "rollback" && unpressedOffer && input.allowed === false;
  return {
    steps: !refusedRollback,
    version:
      input.kind !== "release" || !unpressedOffer || input.version === undefined
        ? null
        : input.version.changing || input.version.invalid
          ? "field"
          : "another",
    rollBackOffer:
      input.kind === "release" && input.outcome === "released" && input.rollBackTo !== undefined,
    reviewAgain:
      input.kind === "release" && input.press === "refused" && movedSinceRead(input.refusal),
  };
}

/** Stage's state where it is not well, in its project row's words, with its one way out. */
export interface StageTrouble {
  readonly words: string;
  /** "Ask <Mate> to fix it": the reader's own Mate in the project; none where they have none. */
  readonly fix?: { readonly name: string; readonly onAsk: () => void } | undefined;
}

/** What stands in a release's seat (`releaseSeatOf`); nothing while that is not read yet. */
export type ReleaseSeatView =
  | { readonly kind: "production"; readonly sites: ChangeSites }
  | {
      readonly kind: "stage";
      readonly sites: ChangeSites | undefined;
      readonly trouble?: StageTrouble | undefined;
    }
  | {
      readonly kind: "missing";
      /** The one answer about Add a Stage (`projectOffers`). */
      readonly press: ProjectPress;
      readonly onAdd: () => void;
      readonly adding: boolean;
    };

/**
 * The seat's one answer: Production's parts once the release is pressed, where they are read;
 * before, Stage's, or the missing Stage once the application is known to have none. Nothing
 * while either is read: never the missing Stage for one not read yet.
 */
export function releaseSeatOf(input: {
  readonly inProduction: boolean;
  readonly production: ChangeSites | undefined;
  readonly next: NextReleaseLinks["where"];
  readonly trouble: StageTrouble | undefined;
  readonly missing: Omit<Extract<ReleaseSeatView, { kind: "missing" }>, "kind">;
}): ReleaseSeatView | undefined {
  if (input.inProduction)
    return input.production === undefined
      ? undefined
      : { kind: "production", sites: input.production };
  const { next } = input;
  if (next.kind === "stage") return { kind: "stage", sites: next.sites, trouble: input.trouble };
  return next.reading ? undefined : { kind: "missing", ...input.missing };
}
