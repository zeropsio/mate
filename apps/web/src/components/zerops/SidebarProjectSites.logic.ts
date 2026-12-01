/**
 * A project's places on its row: the environment tag that speaks only when a place is not calm,
 * and the addresses its globe opens — production's, each stage's, then every Mate's, each address
 * once.
 *
 * Sites is addresses: the places a person opens to follow along. Shared environments keep their
 * own sections. The shared address rule supplies a Mate's Draft, workspace and Preview rows.
 * Sites adds build progress, notes, and the Mate's other services.
 *
 * The tag says one thing, the highest of: production down; an environment that did not come up;
 * a Stage deploy or release that failed; a release going out or Production deploying;
 * a Stage deploy after a merge; a place coming up; what this tab watched land, for `LANDING_MS`.
 *
 * Pure: no clock of its own, no platform globals.
 */
import { hqOperationOf } from "@t3tools/client-runtime/data";
import {
  appAddresses,
  buildProgress,
  buildWords,
  changeOnStage,
  comingLine,
  displayChangeTitle,
  isPlatformSubdomain,
  offered,
  placeAddresses,
  previewBuildInProgress,
  previewStageHolder,
  waitingForPreviewStage,
  acceptedVersionOfRun,
  runVersionOffer,
  runVersionSite,
  type AcceptedRunVersion,
  type AppAddress,
  type AppAddressesInput,
  type AppPlaceVersion,
  type BuildState,
  type BuildWordsInput,
  type ZeropsPublicRoute,
} from "@t3tools/client-runtime/zerops";
import {
  draftAtAddress,
  isMateDraft,
  type AddressVersion,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import { mateParts, type MatePartEntry } from "@t3tools/client-runtime/zerops/mateParts";
import type { PoolPair } from "@t3tools/client-runtime/zerops/servicePairs";
import type { mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  previewAtAddress,
  type PreviewAtAddress,
  type YourAppRead,
} from "@t3tools/client-runtime/zerops/yourAppHas";
import { baseNoteWords } from "@t3tools/client-runtime/zerops";
import {
  jobFailed,
  jobInFlight,
  type HqJob,
  type HqOperation,
} from "@t3tools/client-runtime/zerops/hq";
import type { ZeropsLease, ZeropsVersionRun } from "@t3tools/contracts";
import type { HqChange, HqPreview, RepoListEntry } from "@t3tools/shared/hqChanges";

import { addressTime } from "./browserSites.logic";
import {
  chipFace,
  placeTitle,
  type ChipDot,
  type ChipMenuModel,
  type ChipMenuStop,
  type ProductionChip,
} from "./SidebarProductionChip.logic";
import type { HeadingLanding, HeadingLineInput } from "./SidebarHeadingLine.logic";
import { addressTime } from "./browserSites.logic";

/** The tag's ink: red while production is down, amber for trouble, busy while moving, ok once landed. */
export type SitesTone = "red" | "amber" | "busy" | "ok";

export interface SitesStatus {
  readonly tone: SitesTone;
  /** The tag's word. */
  readonly word: string;
  /** The whole state in a sentence: its tooltip and its accessible name. */
  readonly sentence: string;
  readonly dot: ChipDot;
  /** The section of the addresses it speaks of (`SitesSection.key`). */
  readonly section: string;
}

const PRODUCTION = "production";
/** A stage's section, by its name in any case: the heading line speaks of it by its title. */
const stageKey = (name: string) => `stage:${name.toLocaleLowerCase("en")}`;
const mateKey = (projectId: string) => `mate:${projectId}`;

const DOT: Record<SitesTone, ChipDot> = {
  red: "failed",
  amber: "attention",
  busy: "spinner",
  ok: "ok",
};

const status = (tone: SitesTone, word: string, sentence: string, section: string): SitesStatus => ({
  tone,
  word,
  sentence,
  section,
  dot: DOT[tone],
});

/** "fact · rest", the heading line's way of saying a fact and what follows it. */
const sentenceOf = (fact: string, rest: string | undefined) =>
  rest === undefined || rest.length === 0 ? fact : `${fact} · ${rest}`;

/** "Stage", or the stage's own name where the project has several. */
const stageWord = (stages: HeadingLineInput["stages"], name: string) =>
  stages.length > 1 ? placeTitle(name) : "Stage";

/** The setups an application's operation runs that the tag says while they run. */
const SETUP_KINDS = ["environment", "deploy_key"] as const;
export type ApplicationSetup = (typeof SETUP_KINDS)[number];

/**
 * The setup HQ's navigation shows running on the application, to every device: a stage or a
 * production being added (`environment`) or a deploy key set up or renewed (`deploy_key`), open
 * or waiting on its maker. *Put it live* says itself after the project's name.
 */
export function applicationSetupOf(
  operation: HqOperation | undefined,
): ApplicationSetup | undefined {
  return SETUP_KINDS.find((kind) => {
    const standing = hqOperationOf(operation, kind).kind;
    return standing === "going" || standing === "waiting";
  });
}

const SETUP_WORDS: Readonly<Record<ApplicationSetup, string>> = {
  environment: "An environment is being set up",
  deploy_key: "Its deploy key is being set up",
};

export interface SitesStageDeploy {
  readonly tier: "stage";
  readonly name: string;
  readonly jobs: ReadonlyArray<HqJob>;
}

/** Take the current jobs that can speak for a merge, from the latest job per service. */
export function stageMergeDeploys(
  stages: ReadonlyArray<{
    readonly name: string;
    readonly deploys: ReadonlyArray<HqJob> | undefined;
  }>,
): ReadonlyArray<SitesStageDeploy> {
  return stages.flatMap(({ name, deploys }) => {
    const jobs = deploys?.filter(
      (job) =>
        (job.cause === "merge" || job.cause === "run_again") &&
        (jobInFlight(job) || jobFailed(job)),
    );
    return jobs === undefined || jobs.length === 0 ? [] : [{ tier: "stage", name, jobs }];
  });
}

/** One tag for all the stages, with a failure taking precedence over a deploy under way. */
function stageDeployStatus(
  deploys: ReadonlyArray<SitesStageDeploy> | undefined,
  changes: ReadonlyArray<HqChange> | undefined,
): SitesStatus | undefined {
  let busy: SitesStatus | undefined;
  for (const stage of deploys ?? []) {
    for (const change of changes ?? []) {
      const state = changeOnStage(change, [stage]);
      if (state === undefined || state.kind === "live") continue;
      const words = buildWords({ place: "stage", title: displayChangeTitle(change), state });
      const section = stageKey(stage.name);
      if (state.kind === "failed") return status("amber", words.title, words.line, section);
      busy ??= status("busy", "Deploying on Stage", words.line, section);
    }
  }
  return busy;
}

interface SitesStatusInput {
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  readonly line: HeadingLineInput | undefined;
  /** What this tab watched land, while it stands (`useHeadingLine`). */
  readonly landing: HeadingLanding | undefined;
  /** The setup HQ runs on the application (`applicationSetupOf`). */
  readonly setup?: ApplicationSetup | undefined;
  readonly mergeDeploys?: ReadonlyArray<SitesStageDeploy> | undefined;
  readonly changes?: ReadonlyArray<HqChange> | undefined;
}

/**
 * The environment tag, or nothing while every place is calm — or while this tab's Put it live run
 * stands after the project's name (`ProjectReviewMarks`) and production is only busy: the run says
 * that once, so the row never spins twice for one production.
 */
export function projectSitesStatus(
  input: SitesStatusInput & {
    /** HQ's Put it live of the project is under way (`usePutLiveStanding`). */
    readonly runUnderWay?: boolean | undefined;
  },
): SitesStatus | undefined {
  const status = sitesStatus(input);
  return input.runUnderWay === true && status?.tone === "busy" && status.section === PRODUCTION
    ? undefined
    : status;
}

function sitesStatus(input: SitesStatusInput): SitesStatus | undefined {
  const { prodChip, stageChip, landing } = input;
  const git = prodChip?.git ?? stageChip?.git;

  const production = input.line?.production;
  const stages = input.line?.stages ?? [];
  if (prodChip?.state === "down") {
    return status("red", "Down", chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.coming?.kind === "failed") {
    const fact = sentenceOf("Production didn’t come up", production.coming.reason);
    return status("amber", "Didn’t come up", fact, PRODUCTION);
  }
  const stageDeploy = stageDeployStatus(input.mergeDeploys, input.changes);
  if (stageDeploy?.tone === "amber") return stageDeploy;
  for (const stage of stages) {
    if (stage.coming?.kind !== "failed") continue;
    const fact = `${stageWord(stages, stage.name)} didn’t come up`;
    return status(
      "amber",
      "Didn’t come up",
      sentenceOf(fact, stage.coming.reason),
      stageKey(stage.name),
    );
  }

  if (prodChip?.git === undefined && prodChip?.state === "failed") {
    const words =
      prodChip.version === undefined
        ? "Release failed"
        : `Release failed · still runs ${prodChip.version}`;
    return status("amber", "Release failed", words, PRODUCTION);
  }
  if (git !== undefined)
    return git.blocked || git.standing === "partly" || git.standing === "refused"
      ? status(
          "amber",
          "Push needs attention",
          git.line,
          prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
        )
      : git.standing === "pushing"
        ? status(
            "busy",
            "Pushing",
            git.line,
            prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
          )
        : undefined;
  if (prodChip?.state === "releasing") {
    const word =
      prodChip.next === undefined
        ? "Deploying"
        : prodChip.rollsBackTo === undefined
          ? "Releasing"
          : "Rolling back";
    return status("busy", word, chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.building === true) {
    return status("busy", "Deploying", "Production is deploying", PRODUCTION);
  }
  if (production?.coming?.kind === "coming") {
    const line = comingLine("Production", production.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), PRODUCTION);
  }
  if (stageDeploy !== undefined) return stageDeploy;
  for (const stage of stages) {
    if (stage.coming?.kind !== "coming") continue;
    const line = comingLine(stageWord(stages, stage.name), stage.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), stageKey(stage.name));
  }
  if (input.setup !== undefined)
    return status("busy", "Setting up", SETUP_WORDS[input.setup], stageKey("Stage"));
  // No line to read: the stages' chip still says one is being set up.
  if (input.line === undefined && stageChip?.state === "creating") {
    return status("busy", "Coming up", chipFace(stageChip).words, stageKey("Stage"));
  }
  if (landing?.kind === "live") {
    return status(
      "ok",
      `${landing.version} live`,
      `${landing.version} is live · just now`,
      PRODUCTION,
    );
  }
  if (landing?.kind === "up") {
    return status(
      "ok",
      `${landing.name} is up`,
      `${landing.name} is up · just now`,
      stageKey(landing.name),
    );
  }
  return undefined;
}

/** One address in the popover: its service (and port where it has a second), where. */
export interface SitesLink {
  readonly key: string;
  readonly service: string;
  readonly port: number | undefined;
  readonly host: string;
  readonly url: string;
  readonly address?: AppAddress;
}

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;
type PreviewProgress = Extract<BuildWordsInput, { place: "preview" }>;
type ActiveVersion = { readonly id?: string; readonly activationDate?: string | null };
type SitesPreview = PreviewAtAddress & {
  readonly rebuiltAt?: string;
  readonly note?: string;
};

interface SitesAddress {
  readonly key: string;
  /** The service's hostname; a workspace's alias. */
  readonly service: string;
  readonly url: string | undefined;
}

type SitesService = SitesAddress &
  (
    | { readonly kind: "service" }
    | {
        readonly kind: "draft";
        readonly change: HqChange;
        readonly version: Extract<AddressVersion, { role: "draft" }>;
        readonly unsaved: boolean;
      }
    | {
        readonly kind: "running-version";
        readonly site: ReturnType<typeof runVersionSite>;
        readonly stop: string | null;
      }
    | {
        readonly kind: "preview";
        readonly label: string;
        readonly host: string | undefined;
        readonly why: string | undefined;
        readonly standing: SitesPreview;
        readonly observation: HqPreview | undefined;
        readonly progress?: PreviewProgress;
      }
  );

export type MatePreview = Extract<SitesService, { readonly kind: "preview" }>;

/** Match the running Preview to the work or accepted version the reader is looking at. */
export function isPreviewOf(
  { observation }: MatePreview,
  repo: string,
  number: number,
  version?: number,
): boolean {
  return (
    observation?.repo === repo &&
    observation.number === number &&
    (version === undefined
      ? observation.kind === "work"
      : observation.kind === "version" && observation.version === version)
  );
}

/** A Mate's addresses: its parts' services, then its other addresses. */
interface SitesMateAddresses {
  readonly services: ReadonlyArray<SitesService>;
  readonly links: ReadonlyArray<SitesLink> | undefined;
}

/** A Mate of the project, as its addresses are read. */
export interface SitesMateFacts {
  /** Its own Zerops project. */
  readonly projectId: string;
  readonly name: string;
  /** Its owner's first name, where it is a colleague's. */
  readonly owner: string | undefined;
  /** Its project's public routes; `undefined` while unread. */
  readonly routes: ReadonlyArray<ZeropsPublicRoute> | undefined;
  /** Its project's developer services by hostname, which name a pair's halves; `undefined` unread. */
  readonly hostnames: ReadonlyArray<string> | undefined;
  /** The control plane's hostname (the zcp service), never listed: it serves Mate itself. */
  readonly controlPlane: string | undefined;
  /** Its project's dev pools by hostname, as the services listing names them; `undefined` unread. */
  readonly pools: ReadonlyArray<string> | undefined;
  /**
   * zcp's leases as a conversation of the Mate last read them — zcp keeps one set for the whole
   * Mate; `undefined` while none is read, never none.
   */
  readonly leases: ReadonlyArray<ZeropsLease> | undefined;
  /** The pairs its envelope keys by a dev pool; none unread. */
  readonly poolPairs: ReadonlyArray<PoolPair> | undefined;
  /** The services its envelope marks as a repository's stand-in (`standInsOf`); none unread. */
  readonly standIns?: ReadonlyArray<string> | undefined;
  readonly yourApp?: YourAppRead | undefined;
  readonly copies?: ReturnType<typeof mateCopiesRead>["copies"] | undefined;
  readonly repositories?: ReadonlyArray<RepoListEntry> | undefined;
  readonly versionRuns?: ReadonlyArray<ZeropsVersionRun> | undefined;
  readonly runOwner?: boolean | undefined;
  readonly runVersions?:
    | ReadonlyArray<Pick<HqChange, "repo" | "number" | "mateProjectId" | "acceptedVersion">>
    | undefined;
  /** Active deploy identity only connects a known unpassed place to its own build result. */
  readonly activeVersions?: ReadonlyMap<string, ActiveVersion>;
}

const matePartsOf = (mate: SitesMateFacts) =>
  mateParts({
    services: (mate.hostnames ?? []).map((hostname) => ({ hostname })),
    routes: mate.routes ?? [],
    controlPlane: mate.controlPlane,
    pools: mate.pools,
    poolPairs: mate.poolPairs,
    previewParts: mate.yourApp?.preview,
    standIns: mate.standIns,
    leases: mate.leases,
  });

/** Copies supply the running pool addresses and the checkout and servers of a classic dev service. */
export const readsLeases = (mate: SitesMateFacts): boolean =>
  (mate.pools ?? []).length > 0 ||
  (mate.yourApp?.history?.some((change) => isMateDraft(change, mate.projectId)) ?? false) ||
  matePartsOf(mate).parts.some((part) => !part.pooled && part.dev.length > 0);

/** Input to the address rule, with the build progress and notes Sites can show beside its verdict. */
export function mateSitesRows(mate: SitesMateFacts): SitesMateAddresses | undefined {
  const runs = (mate.versionRuns ?? []).filter(({ state }) => state !== "stopped");
  const routes = mate.routes;
  if (routes === undefined && runs.length === 0 && !mate.leases?.length) return undefined;
  const { parts, others } = matePartsOf(mate);
  const drafts = mate.yourApp?.history?.filter((change) => isMateDraft(change, mate.projectId));
  const leasesByAlias = new Map(mate.leases?.map((lease) => [lease.alias, lease]));
  const { yourApp } = mate;
  const ofThisMate = (change: Pick<HqChange, "mateProjectId">) =>
    change.mateProjectId === mate.projectId;
  const activeBuilds = (yourApp?.changes ?? yourApp?.history ?? [])
    .filter(ofThisMate)
    .flatMap(({ previewBuild }) =>
      previewBuild?.state === "queued" || previewBuild?.state === "building" ? [previewBuild] : [],
    );
  const shownBuilds = new Set<string>();
  const services = new Map<string, SitesService>();
  const add = (row: SitesService, addresses: MatePartEntry["otherAddresses"] = []) => {
    if (services.has(row.key)) return;
    services.set(row.key, row);
    for (const address of addresses) {
      const key = `${row.key}:${address.url}`;
      services.set(key, { ...row, key, ...address });
    }
  };
  for (const part of parts) {
    for (const { otherAddresses, key, service, url } of part.dev) {
      const entry = { key, service, url };
      const lease = leasesByAlias.get(entry.service);
      const draft =
        entry.url === undefined
          ? undefined
          : draftAtAddress({
              drafts,
              service: entry.service,
              pooled: part.pooled,
              lease,
              repositories: mate.repositories,
              copies: mate.copies,
            });
      if ((part.pooled || routes === undefined) && draft === undefined) continue;
      const unsaved = lease?.unsaved;
      add(
        draft !== undefined
          ? {
              ...entry,
              kind: "draft",
              change: draft,
              version: { role: "draft", title: displayChangeTitle(draft), number: draft.number },
              unsaved:
                unsaved !== undefined && (unsaved.fileCount > 0 || unsaved.unpushedCommits > 0),
            }
          : { ...entry, kind: "service" },
        otherAddresses,
      );
    }
    const stage = part.preview;
    if (stage === undefined || routes === undefined) continue;
    const observed = yourApp?.preview?.find((answer) => answer.part === stage.service);
    const { standing, failedBuild } = previewAtAddress({
      read: yourApp,
      preview: observed,
      projectId: mate.projectId,
      activeVersion: mate.activeVersions?.get(stage.service),
    });
    const active =
      observed === undefined
        ? undefined
        : activeBuilds.find(
            (build) =>
              !shownBuilds.has(build.id) &&
              (build.steps?.length
                ? build.steps.some((step) => step.part === stage.service)
                : build.repo === observed.repo),
          );
    if (active !== undefined) shownBuilds.add(active.id);
    const stopped =
      observed?.kind === "unpassed" && failedBuild === undefined
        ? (yourApp?.changes ?? yourApp?.history ?? [])
            .filter(ofThisMate)
            .map(({ previewBuild }) => previewBuild)
            .find(
              (build) =>
                build?.state === "stopped" &&
                build.repo === observed.repo &&
                build.steps?.some(({ part }) => part === stage.service),
            )
        : undefined;
    const build = active ?? failedBuild ?? stopped;
    const progress = build === undefined ? undefined : previewProgress(build, yourApp, mate.name);
    const { otherAddresses, ...entry } = stage;
    add(
      {
        ...entry,
        kind: "preview",
        label: "Preview",
        host: entry.url === undefined ? undefined : new URL(entry.url).host,
        why: undefined,
        observation: observed,
        standing: previewStanding(standing, yourApp, stage.service),
        ...(progress === undefined ? {} : { progress }),
      },
      otherAddresses,
    );
  }
  for (const run of runs) {
    const version = acceptedVersionOfRun(run, mate.projectId, mate.runVersions ?? []);
    const offered = runVersionOffer({
      owner: mate.runOwner === true,
      supported: true,
      accepted: true,
      run,
      version,
    });
    const active = offered?.kind === "active" ? offered : undefined;
    const { line, addresses } = active ?? runVersionSite(run, version);
    const address = addresses[0];
    add({
      kind: "running-version",
      key: `run:${run.id}`,
      service: version?.title ?? "",
      url: address?.url,
      site: { line, addresses },
      stop: active?.stop ?? null,
    });
  }
  return {
    services: [...services.values()],
    links: routes === undefined ? undefined : ownDomainsFirst(others),
  };
}

function previewProgress(
  build: PreviewBuild,
  read: YourAppRead | undefined,
  mate: string,
): PreviewProgress | undefined {
  const ownsBuild = (change: Pick<HqChange, "previewBuild">) =>
    change.previewBuild?.id === build.id;
  const change = read?.changes?.find(ownsBuild) ?? read?.history?.find(ownsBuild);
  if (change === undefined) return undefined;
  const state = previewProgressState(build, change, mate);
  if (state === undefined) return undefined;
  const version = change.acceptedVersion;
  return {
    place: "preview",
    origin: build.origin === "rebuild" ? "rebuild" : "accept",
    title:
      build.origin === "rebuild" && version !== undefined && version.number === build.version
        ? version.title
        : displayChangeTitle(change),
    state,
  };
}

function previewProgressState(
  build: PreviewBuild,
  change: Pick<HqChange, "next" | "standing">,
  mate: string,
): BuildState | undefined {
  if (build.state === "queued" || build.state === "building") {
    if (build.wait === "offline") return { kind: "waiting", reason: { kind: "offline", mate } };
    if (
      build.wait === "stage" ||
      build.reason === "stage_unavailable" ||
      build.retryAt !== undefined
    ) {
      const holder = previewStageHolder(change.next, build.repo);
      return waitingForPreviewStage(build, mate, holder, addressTime);
    }
    if (build.state === "queued") return { kind: "waiting", reason: { kind: "queued" } };
    return previewBuildInProgress(build.steps);
  }
  if (build.state === "failed") {
    const result = build.parts?.find(({ outcome }) => outcome === "failed");
    const step = result ?? buildProgress(build.steps).find(({ state }) => state === "failed");
    const reason = result?.reason ?? build.reason;
    const draft = change.standing?.draft;
    return {
      kind: "failed",
      ...(step === undefined
        ? {}
        : {
            step: { part: step.part, ...(step.phase === undefined ? {} : { phase: step.phase }) },
          }),
      ...(reason === undefined ? {} : { reason }),
      ...(draft?.kind === "failed" && draft.notice === "taken" ? { told: mate } : {}),
    };
  }
  if (build.state === "stopped") return { kind: "stopped" };
  return undefined;
}

function previewStanding(
  standing: PreviewAtAddress,
  read: YourAppRead | undefined,
  service: string,
): SitesPreview {
  if (standing.kind !== "version" || standing.has === undefined) return standing;
  const { has } = standing;
  const build = has.change.build;
  const part = build?.parts?.find(({ part }) => part === service);
  const at = part?.probe?.at ?? build?.at;
  const rebuiltAt =
    build?.origin === "rebuild" &&
    build.state === "passed" &&
    part?.outcome === "ok" &&
    at !== undefined &&
    has.at !== undefined &&
    Date.parse(at) > Date.parse(has.at)
      ? at
      : undefined;
  const note =
    has.change.notes === undefined
      ? undefined
      : baseNoteWords(has.change.notes, (number) => {
          const matches = (change: Pick<HqChange, "repo" | "number">) =>
            change.repo === has.change.repo && change.number === number;
          return (read?.changes?.find(matches) ?? read?.history?.find(matches))?.title;
        });
  return {
    ...standing,
    ...(rebuiltAt === undefined ? {} : { rebuiltAt }),
    ...(note === undefined ? {} : { note }),
  };
}

type SitesAddressRow = Pick<AppAddress, "key" | "host" | "tab" | "line"> & {
  readonly kind: "draft" | "workspace" | "preview";
  readonly service: string | undefined;
  readonly url: string | undefined;
  readonly unsaved: boolean;
  readonly preview: MatePreview | undefined;
};

export type SitesMateRow = SitesAddressRow | Extract<SitesService, { kind: "running-version" }>;

/** Lay out the owner's addresses with the details that belong to Sites. */
export function mateAddressRows(
  addresses: ReadonlyArray<AppAddress>,
  evidence: ReadonlyArray<SitesService>,
): ReadonlyArray<SitesMateRow> {
  const byUrl = new Map(evidence.map((site) => [site.url, site]));
  const rows = addresses.flatMap((address): ReadonlyArray<SitesAddressRow> => {
    const { kind, key, host, tab, line } = address;
    if (kind !== "draft" && kind !== "workspace" && kind !== "preview") return [];
    const site = byUrl.get(address.url);
    return [
      {
        kind,
        key,
        host,
        tab,
        line,
        service: site?.service ?? address.part,
        url: offered(address) ? address.url : undefined,
        unsaved: kind === "draft" && site?.kind === "draft" && site.unsaved,
        preview: kind === "preview" && site?.kind === "preview" ? site : undefined,
      },
    ];
  });
  return [...rows, ...evidence.filter((site) => site.kind === "running-version")];
}

/**
 * A list's addresses with the domains of the project's own before the platform's subdomains, each
 * kind in the order given: people reach a place at the domain its owner gave it, so that is what
 * a Sites list leads with — in a place, a Mate and the whole project alike.
 */
function ownDomainsFirst<Link extends { readonly host: string }>(
  links: ReadonlyArray<Link>,
): ReadonlyArray<Link> {
  return [
    ...links.filter((link) => !isPlatformSubdomain(link.host)),
    ...links.filter((link) => isPlatformSubdomain(link.host)),
  ];
}

/** One section of the popover: a place with its state, or a Mate. */
export type SitesSection =
  | {
      readonly kind: "place";
      readonly key: string;
      readonly title: string;
      readonly place: "production" | "stage";
      readonly addressLine: ReadonlyArray<string> | undefined;
      /**
       * Nothing is deployed there: one quiet row, its title and its state word — no address, no
       * domain or address offer, nothing to manage yet.
       */
      readonly quiet: boolean;
      /** Its row in the place's menu; `undefined` while the place is not read. */
      readonly stop: ChipMenuStop | undefined;
      /** `undefined` while unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
    }
  | {
      readonly kind: "mate";
      readonly key: string;
      readonly title: string;
      readonly projectId: string;
      readonly owner: string | undefined;
      /** Its other addresses; `undefined` while unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
      readonly services: ReadonlyArray<SitesMateRow>;
    };

/**
 * The popover's sections, in order: production, each stage (and each being created), then each
 * Mate in the order given. Every address appears once, where it first appears. A Mate with no
 * address and no part's service shows no section; one not read yet shows a reading one, as does a place
 * the project has but has not read.
 */
export function sitesRows(input: {
  /** Both application doors list places and services with addresses. */
  readonly answering?: boolean;
  readonly production: ChipMenuModel | undefined;
  /** The project has a production its chip has not read yet. */
  readonly productionUnread: boolean;
  readonly stages: ChipMenuModel | undefined;
  /** Stages the project has, by name, whose chip has not read them yet. */
  readonly unreadStages: ReadonlyArray<string>;
  /** The application's place addresses, `undefined` while unread. */
  readonly placeAddresses: ReadonlyArray<AppAddress> | undefined;
  readonly placeVersions?: ReadonlyArray<AppPlaceVersion> | undefined;
  readonly mates: ReadonlyArray<SitesMateFacts>;
  readonly services?: AppAddressesInput["services"];
}): ReadonlyArray<SitesSection> {
  const seen = new Set<string>();
  const unseen = ({ url }: { readonly url: string | undefined }) => {
    if (url === undefined) return true;
    if (seen.has(url)) return false;
    seen.add(url);
    return true;
  };
  const place = (stop: ChipMenuStop, kind: "production" | "stage"): ReadonlyArray<SitesSection> => {
    const quiet = stop.git === undefined && stop.empty === true;
    const belongs = (address: {
      readonly kind: AppAddress["kind"];
      readonly environmentId?: string | undefined;
      readonly projectId?: string | undefined;
    }) =>
      address.kind === kind &&
      (stop.outside === true
        ? address.environmentId === undefined
        : stop.projectId !== undefined &&
          (kind === "stage"
            ? address.environmentId === stop.projectId
            : address.projectId === stop.projectId));
    const addresses = stop.git !== undefined || quiet ? [] : input.placeAddresses?.filter(belongs);
    if (input.answering && kind === "production" && addresses?.length === 0) return [];
    const links =
      addresses === undefined
        ? undefined
        : ownDomainsFirst(addresses)
            .filter(unseen)
            .map((address) => ({
              key: address.key,
              service: address.part ?? address.host,
              port: undefined,
              host: address.host,
              url: address.url,
              address,
            }));
    const primary = links?.find(({ address }) => offered(address)) ?? links?.[0];
    return [
      {
        kind: "place",
        key: kind === "production" ? PRODUCTION : stageKey(stop.name),
        title: kind === "production" ? "Production" : placeTitle(stop.name),
        place: kind,
        addressLine: primary?.address.line ?? input.placeVersions?.find(belongs)?.line,
        quiet,
        stop,
        links,
      },
    ];
  };
  const unread = (name: string, kind: "production" | "stage"): SitesSection => ({
    kind: "place",
    key: kind === "production" ? PRODUCTION : stageKey(name),
    title: kind === "production" ? "Production" : placeTitle(name),
    place: kind,
    addressLine: undefined,
    quiet: false,
    stop: undefined,
    links: undefined,
  });
  const places: Array<SitesSection> = [
    ...(input.production?.stops.flatMap((stop) => place(stop, "production")) ??
      (input.productionUnread && !input.answering ? [unread("production", "production")] : [])),
    ...(input.stages?.stops.flatMap((stop) => place(stop, "stage")) ??
      input.unreadStages.map((name) => unread(name, "stage"))),
  ];
  const mateEvidence = input.mates.map((mate) => ({ mate, evidence: mateSitesRows(mate) }));
  const addresses = appAddresses({
    places: [],
    mates: mateEvidence.map(({ mate, evidence }) => ({
      projectId: mate.projectId,
      name: mate.name,
      sites: evidence?.services.filter((site) => site.kind !== "running-version") ?? [],
      copies: mate.copies,
      deployments: new Map(
        [...(mate.activeVersions ?? [])].flatMap(([service, version]) =>
          version.id === undefined ? [] : [[service, version.id] as const],
        ),
      ),
    })),
    services: input.services ?? {},
    addressTime,
  });
  const mates = mateEvidence.flatMap(({ mate, evidence }): ReadonlyArray<SitesSection> => {
    const services = mateAddressRows(
      addresses.filter((address) => address.mate?.projectId === mate.projectId),
      evidence?.services ?? [],
    ).filter(unseen);
    const kept = evidence?.links?.filter(unseen);
    if (kept !== undefined && kept.length === 0 && services.length === 0) return [];
    return [
      {
        kind: "mate",
        key: mateKey(mate.projectId),
        title: mate.name,
        projectId: mate.projectId,
        owner: mate.owner,
        links: kept,
        services,
      },
    ];
  });
  return [...places, ...mates];
}

/** How many addresses the sections list: every address, and each Mate's service that has one. */
export function sitesLinkCount(sections: ReadonlyArray<SitesSection>): number {
  return sections.reduce(
    (count, section) =>
      count +
      (section.links?.length ?? 0) +
      (section.kind === "mate"
        ? section.services.reduce(
            (total, row) =>
              total +
              (row.kind === "running-version"
                ? row.site.addresses.length
                : row.url === undefined
                  ? 0
                  : 1),
            0,
          )
        : 0),
    0,
  );
}

/**
 * Whether the project has no address anywhere in the sections already read.
 */
export function sitesHoldNothing(sections: ReadonlyArray<SitesSection>): boolean {
  return sitesLinkCount(sections) === 0;
}

/**
 * The sections a filter leaves: the addresses and a Mate's services whose hostname, host, section
 * or owner holds every word of it; a section left with nothing hides. An empty filter keeps
 * everything.
 */
export function filterSites(
  sections: ReadonlyArray<SitesSection>,
  query: string,
): ReadonlyArray<SitesSection> {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return sections;
  return sections.flatMap((section): ReadonlyArray<SitesSection> => {
    const whose = [section.title, section.kind === "mate" ? section.owner : undefined];
    const holds = (parts: ReadonlyArray<string | undefined>) => {
      const said = [...whose, ...parts]
        .filter((part) => part !== undefined)
        .join(" ")
        .toLocaleLowerCase();
      return words.every((word) => said.includes(word));
    };
    const links = (section.links ?? []).filter((link) => holds([link.service, link.host]));
    if (section.kind === "place") return links.length === 0 ? [] : [{ ...section, links }];
    const services = section.services.filter((row) =>
      row.kind === "running-version"
        ? holds([...row.site.line, ...row.site.addresses.map(({ host }) => host)])
        : holds([row.tab, ...row.line, row.service, row.host]),
    );
    return links.length === 0 && services.length === 0 ? [] : [{ ...section, links, services }];
  });
}

/**
 * Production's address, which a ⌘-click on the globe opens straight away — only where it is the
 * only one (`placeAddresses`: a second port of a service is the same page). With several parts'
 * addresses none stands for production: the click offers each to open (MODEL §6).
 */
export function productionUrl(production: ChipMenuModel | undefined): string | undefined {
  const addresses = placeAddresses(production?.stops.flatMap((stop) => stop.routes) ?? []);
  return addresses.length === 1 ? addresses[0]?.url : undefined;
}
