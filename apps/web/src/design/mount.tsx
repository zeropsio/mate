import { RegistryContext } from "@effect/atom-react";
import {
  accountReadsAtom,
  agentUsage,
  makeAccountStore,
  makeMateImages,
  mateFeedReadsAtom,
  platformMembership,
  shownHqAppChangesAtom,
  type AccountStore,
  type OperationExecutor,
  type OperationInput,
  type OperationResult,
  type Operations,
  type AccountSettingsReads,
  type SettingsReadKind,
} from "@t3tools/client-runtime/data";
import { fixtureOrganization, liveProjects, ORG } from "@t3tools/client-runtime/data/fixtures";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@t3tools/client-runtime/state/threads";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { initialContainer, initialEnvironment } from "@t3tools/client-runtime/zerops/environments";
import { ZeropsServiceId } from "@t3tools/client-runtime/zerops/data";
import type { StopService } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";
import {
  UsageReportQuery,
  type CrewSnapshot,
  type EnvironmentId,
  type OrchestrationThread,
  type OrchestrationThreadActivity,
  type ScopedThreadRef,
  type UsageReport,
} from "@t3tools/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
  RouterProvider,
} from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ClientSettingsPatch } from "@t3tools/contracts/settings";
import type { ComponentProps, ComponentType, CSSProperties, ReactElement } from "react";

import { ChevronRightIcon } from "lucide-react";

import { MateImagesContext } from "~/assets/MateImages";
import { imagePresentationsOf } from "~/assets/imagePresentation";
import { useExpressOpen } from "~/components/express/expressOpen";
import { HarnessPage, type HarnessPageKind } from "./panel-frame.fixtures";
import { Button } from "~/components/ui/button";
import { TEXT_EDGE } from "~/components/chat/runTray";
import { Sidebar, SidebarProvider } from "~/components/ui/sidebar";
import { StatusPage } from "~/components/ui/status-page";
import { ToastProvider } from "~/components/ui/toast";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import { useUpdateClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { deriveTimelineEntries, deriveWorkLogEntries } from "~/session-logic";
import { harnessRunCards, type HarnessTimeline } from "~/components/chat/__fixtures__/runCards";
import { GivenRunCards } from "~/components/chat/useEngineCardPaging";
import { environmentProjects } from "~/state/projects";
import { environmentThreadStateAtom } from "~/state/threads";
import type { ChatMessage } from "~/types";
import { SettingsReadHostsContext } from "~/zerops/accountSettingsReads";
import { AccountDataContext, AccountStoreContext, type AccountData } from "~/zerops/accountData";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import { bindAccountFlow } from "~/zerops/accountForge";
import {
  accountOperations,
  AccountOperationsContext,
  type AccountOperationExecutors,
} from "~/zerops/accountOperations";
import { RunningNowFixture } from "~/zerops/activity/useRunningNow";
import { zeropsFeeds } from "~/zerops/feeds";
import type { ZeropsMateDirectory } from "~/zerops/mateIdentities";
import { useNewMateDialog } from "~/zerops/newMate";
import { recoveryOwnerOf, type RecoveryInvocation } from "~/zerops/recoveryOutcomes";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import { allCandidateListingAtom } from "~/zerops/useZeropsCandidates";
import { FixedNowContext } from "~/zerops/useNowMs";
import { hqPeopleAtom } from "~/state/zerops";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { useRightPanelStore, type ThreadRightPanelState } from "~/rightPanelStore";

import { withMay } from "./evidence-may.fixtures";
import { NOW } from "./time.fixtures";

/** The kit's reference clock as a DateTime, for fixtures whose contract holds one. */
export const fixtureNow = DateTime.makeUnsafe(NOW);

interface FlowState<Id extends string> {
  readonly id: Id;
  readonly label: string;
  /** The rail's group: states that share it fold under one heading, in their order. */
  readonly group?: string;
}

/** A flow's states file, `<name>.states.ts`: its file name is the flow's name and address. */
export interface FlowStates<Id extends string = string> {
  readonly title: string;
  readonly area: string;
  readonly states: readonly [FlowState<Id>, ...FlowState<Id>[]];
}

type ShownKinds<State> = State extends { readonly shows: infer Kind } ? Kind : never;
type MissingKinds<State, Kind> = Exclude<Kind, ShownKinds<State>>;

type DecisionCoverage<State, Kind extends string> = [Kind] extends [never]
  ? unknown
  : { readonly states: readonly { readonly shows: Kind }[] } & (MissingKinds<
      State,
      Kind
    > extends never
      ? unknown
      : { readonly missingKinds: MissingKinds<State, Kind> });

const FRAMES = {
  menu: "h-dvh bg-background text-foreground",
  page: "flex h-dvh flex-col bg-background text-foreground",
  conversation: "flex h-dvh flex-col bg-background text-foreground px-3 pt-3 sm:px-5 sm:pt-4",
  popover:
    "m-4 w-96 max-w-[calc(100%-2rem)] overflow-hidden rounded-card bg-popover text-popover-foreground shadow-popup [--available-height:calc(100dvh-2rem)]",
  panel: "flex h-dvh justify-end bg-background text-foreground",
  toast: "h-dvh bg-background text-foreground",
};

type StoreCommit =
  | Extract<
      Parameters<AccountStore["dispatch"]>[0],
      {
        readonly kind:
          | "baseline-commit"
          | "held-press"
          | "delivery"
          | "membership"
          | "rows"
          | "stream"
          | "access";
      }
    >
  | OperationInput;

/** HQ's stream live for what the evidence describes and a press reads, unless it tells the stream itself. */
function liveScopes(
  orgId: string,
  commits: ReadonlyArray<StoreCommit>,
): ReadonlyArray<StoreCommit> {
  const link = `hq:${orgId}` as const;
  const told = new Set<string>(
    commits.flatMap((commit) => (commit.kind === "stream" ? [commit.key] : [])),
  );
  if (told.has(link)) return [];
  const pressed = new Set<string>(
    ["hq-organization", "hq-structures", "hq-app-deploys", "hq-placements"].map(
      (scope) => `${link}:${scope}`,
    ),
  );
  const described = commits.flatMap((commit) =>
    commit.kind === "baseline-commit" &&
    (pressed.has(commit.scope) || commit.scope.startsWith(`${link}:hq-app-detail:`))
      ? [commit.scope]
      : [],
  );
  const live = [...new Set(described)].filter((scope) => !told.has(scope));
  if (live.length === 0) return [];
  return [link, ...live].flatMap((key) =>
    [
      { kind: "demand", demanded: true } as const,
      { kind: "attempt" } as const,
      { kind: "handshake" } as const,
      { kind: "baseline-committed" } as const,
    ].map((event) => ({ kind: "stream" as const, key, now: Date.now(), event })),
  );
}

export interface FlowEvidence {
  readonly viewer: Pick<ZeropsSessionValue, "user" | "activeOrganization"> &
    Partial<Pick<ZeropsSessionValue, "status" | "organizationStatus">>;
  readonly account?: {
    readonly orgId: string;
    readonly commits: ReadonlyArray<StoreCommit>;
    readonly recoveryInvocations?: ReadonlyArray<RecoveryInvocation>;
    readonly usageReport?: Omit<UsageReport, "query">;
    /** The report's groups by the grouping the page asks for; `usageReport`'s own without one. */
    readonly usageGroups?: Partial<Record<UsageReportQuery["groupBy"], UsageReport["groups"]>>;
    /** When the usage report lands after it is asked for; at once without it. */
    readonly usageAtMs?: number;
  };
  readonly atomSeeds?: {
    readonly mates?: ZeropsMateDirectory;
    /** The people HQ named, by Zerops user id (`useRecordedPerson`). */
    readonly people?: Atom.Type<typeof hqPeopleAtom>;
    readonly candidates?: Atom.Type<typeof allCandidateListingAtom>;
    readonly appChanges?: Atom.Type<typeof shownHqAppChangesAtom>;
    /** The projects the reader's environments hold (`useProjects`). */
    readonly projects?: Atom.Type<typeof environmentProjects.projectsAtom>;
    /** The crew each Mate's feed answers with, by the Mate's environment. */
    readonly crews?: ReadonlyArray<readonly [environmentId: EnvironmentId, crew: CrewSnapshot]>;
    readonly stopServices?: Readonly<
      Record<
        string,
        Omit<Extract<Shown<never>, { state: "known" }>, "value"> & {
          readonly services: ReadonlyArray<
            Omit<StopService, "service" | "runWord"> &
              Partial<Pick<StopService, "runWord">> & { readonly serviceId: string }
          >;
        }
      >
    >;
  };
  readonly running?: Readonly<Record<string, ReadonlyArray<RunningLine>>>;
  /** Conversations as their Mate sends them: what a card reads of the asks its turn made. */
  readonly threads?: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly thread: OrchestrationThread;
  }>;
  /** The application the person pressed Add a Mate on. */
  readonly addMateTo?: string;
  /**
   * A Mate's pictures, drawn instead of read from its container: by the path a conversation names
   * (a picture ask's) or a sent picture's attachment id, the SVG each is drawn from.
   */
  readonly pictures?: Readonly<Record<string, string>>;
  /** The Board's presses are offered here, as to a signed-in person; none is sent. */
  readonly boardPresses?: true;
  /** What HQ answers a write pressed here, by the write's kind; any other is not sent. */
  readonly refusals?: Readonly<Record<string, HqWriteRefusal>>;
  /** The result HQ takes a write pressed here with, by the write's kind. */
  readonly answers?: Readonly<Record<string, OperationResult>>;
  /** The person's settings on this device, as Settings holds them (its Labs switches). */
  readonly clientSettings?: ClientSettingsPatch;
  /** Conversations' side panels as the person left them, by thread key (`useRightPanelStore`). */
  readonly rightPanels?: Readonly<Record<string, ThreadRightPanelState>>;
  /** The picture ask's step open in Adobe Express, its card saying so (`useExpressOpen`). */
  readonly expressWorking?: { readonly key: string; readonly step: number };
  /**
   * Reads that land after the first frame, each at its own time from the mount, as a cold load
   * meets them. What is listed here is absent from the first frame.
   */
  readonly arrivals?: ReadonlyArray<FlowArrival>;
}

type StopServicesSeeds = NonNullable<NonNullable<FlowEvidence["atomSeeds"]>["stopServices"]>;

/** One read landing: store commits, the Zerops listing or what the stops run. */
export interface FlowArrival {
  readonly atMs: number;
  readonly commits?: ReadonlyArray<StoreCommit>;
  readonly candidates?: Atom.Type<typeof allCandidateListingAtom>;
  readonly stopServices?: StopServicesSeeds;
}

/** Use the conversation's projections for a transcript fixture supplied as thread evidence. */
export function fixtureTimeline(
  thread: ScopedThreadRef,
  messages: ReadonlyArray<ChatMessage>,
  activities: ReadonlyArray<OrchestrationThreadActivity>,
) {
  const { entries } = deriveZeropsThreadModel({ activities });
  return {
    threadKey: scopedThreadKey(thread),
    entries: deriveTimelineEntries(messages, [], [], entries),
  };
}

/**
 * The entries an engine conversation's thread draws (`engineThreadOfRecords`): its messages and
 * its work, background commands with their ends, as the app reads an engine Mate's.
 */
export function engineFixtureTimeline(thread: {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
}) {
  return deriveTimelineEntries(thread.messages, deriveWorkLogEntries(thread.activities));
}

/** Seed a remembered Mate environment in the design mount's account store. */
export function fixtureMateLink(
  orgId: string,
  projectId: string,
  key: string,
  environmentId: EnvironmentId,
): StoreCommit {
  return {
    kind: "rows",
    scope: `mate:${projectId}:link`,
    generation: 0,
    method: "read",
    via: "mate-direct",
    rows: [
      {
        family: "mateLink",
        id: key,
        revision: { kind: "mate-link", sequence: 1 },
        value: {
          key,
          projectId,
          orgId,
          origin: null,
          shown: true,
          watched: true,
          environment: initialEnvironment({ record: environmentId }),
          container: initialContainer(),
        },
      },
    ],
  };
}

interface FlowRoute {
  /** The route's path pattern, with named parameters where it has them. */
  readonly path: `/${string}`;
  /** The initial history entry, including any search. */
  readonly entry: `/${string}`;
}

export interface EvidenceFixture<Props extends object> {
  readonly kind: "evidence";
  readonly props: Props;
  readonly evidence: FlowEvidence;
  readonly route?: FlowRoute;
}

interface RouteFixture<Props extends object> {
  readonly kind: "route";
  readonly props: Props;
  readonly route: FlowRoute;
}

type MountFixture<Props extends object> = EvidenceFixture<Props> | RouteFixture<Props>;
type Fixture<Props extends object> = Props | MountFixture<Props>;

function isMountFixture<Props extends object>(
  fixture: Fixture<Props>,
): fixture is MountFixture<Props> {
  return (
    "kind" in fixture &&
    "props" in fixture &&
    ((fixture.kind === "evidence" && "evidence" in fixture) ||
      (fixture.kind === "route" && "route" in fixture))
  );
}

// The design pages' own account: what a page keeps in the browser (a canvas's unsent steps) is
// kept under it, never a real account's. The unit files that share a worker read these fixtures with
// no browser: an account left open there writes a later file's draft into a window that is gone.
if (typeof window !== "undefined") openAccountLifetime("design-flows");

const ignore = () => {};
const noSessionChange = async () => {};
const holdNothing = () => ignore;
const unreadStop = Atom.make<Shown<never>>({ state: "unread", waitingFor: null });

function FixtureStopServices({
  seeds,
  children,
}: {
  readonly seeds: NonNullable<FlowEvidence["atomSeeds"]>["stopServices"];
  readonly children: ReactElement;
}) {
  useEffect(() => {
    if (seeds === undefined) return;
    return bindAccountFlow({
      stops: {
        services: (project) => {
          const seed = seeds[project.projectId];
          if (seed === undefined) return unreadStop;
          const { services, ...read } = seed;
          return Atom.make({
            ...read,
            value: services.map(({ serviceId, ...entry }): StopService => ({
              runWord: "running",
              ...entry,
              service: { kind: "service", project, serviceId: ZeropsServiceId.make(serviceId) },
            })),
          });
        },
        demand: holdNothing,
        version: () => unreadStop,
        holdVersions: holdNothing,
        dispose: ignore,
      },
    });
  }, [seeds]);
  return children;
}

const UNREAD_CANDIDATES: Atom.Type<typeof allCandidateListingAtom> = {
  state: "unread",
  waitingFor: null,
};

/** Lands each arrival at its time; the stops' answers join the seeds as they land. */
function FixtureArrivals({
  arrivals,
  registry,
  seeds,
  store,
  children,
}: {
  readonly arrivals: ReadonlyArray<FlowArrival>;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly seeds: StopServicesSeeds | undefined;
  readonly store: AccountStore;
  readonly children: ReactElement;
}) {
  const [stops, setStops] = useState(seeds);
  useEffect(() => {
    const timers = arrivals.map((arrival) =>
      setTimeout(() => {
        for (const commit of arrival.commits ?? []) store.dispatch(withMay(commit));
        // The listing is derived with no writer: the fixture's value stands in for its answer.
        if (arrival.candidates !== undefined)
          registry.ensureNode(allCandidateListingAtom).setInitialValue(arrival.candidates);
        const landed = arrival.stopServices;
        if (landed !== undefined) setStops((held) => ({ ...held, ...landed }));
      }, arrival.atMs),
    );
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [arrivals, registry, store]);
  return <FixtureStopServices seeds={stops}>{children}</FixtureStopServices>;
}

const decodeUsageQuery = Schema.decodeUnknownSync(Schema.fromJsonString(UsageReportQuery));
const noAccountOperation = async () => {
  throw new Error("The design mount has no account connection.");
};

/** The Board's writes as a signed-in account holds them, every press unanswered (`boardPresses`). */
const unsentBoard = {
  target: { api: "", orgId: "" },
  settingsReadHost: (_api: string, kind: SettingsReadKind) =>
    kind === "taskSources"
      ? {
          demandOrg: holdNothing,
          demandApp: holdNothing,
          wantTask: holdNothing,
          doneTask: () => new Promise<null>(() => {}),
        }
      : null,
} as unknown as AccountSettingsReads;

type HqWriteRefusal = Parameters<typeof hqRefusalWords>[0];

/** The kit's executors, HQ's taking each write of `answers` and refusing each of `refusals`. */
const answeringExecutors = (
  refusals: Readonly<Record<string, HqWriteRefusal>>,
  answers: Readonly<Record<string, OperationResult>>,
): AccountOperationExecutors => ({
  ...kitExecutors,
  hq: {
    ...kitExecutors.hq,
    submit: (requestId, intent) => {
      if (intent.kind in answers)
        return Effect.succeed({
          requestId,
          operationId: requestId,
          executor: "hq" as const,
          affected: [],
          handles: [],
          acceptance: { kind: "accepted" as const, result: answers[intent.kind] },
          outcome: { kind: "succeeded" as const, evidence: "kit" },
        });
      const refusal = refusals[intent.kind];
      if (refusal === undefined) return refuseKitWrite(requestId, intent);
      return Effect.fail({
        outcome: "definitive-refusal",
        message: hqRefusalWords(refusal),
        code: refusal.reason ?? refusal.code,
        ...(refusal.change === undefined ? {} : { change: refusal.change }),
      });
    },
  },
});

const KIT_WRITE_REFUSAL = "The design kit sends nothing.";
const refuseKitWrite: OperationExecutor["submit"] = () =>
  Effect.fail({
    outcome: "transient",
    writeNotSent: true,
    message: KIT_WRITE_REFUSAL,
  });

// Both HQ side doors record the intent through the same coordinator. The kit discards
// the candidate and code, and its executor refuses the write.
const submitWithoutCredential = (
  operations: Operations,
  requestId: string,
  intent: Parameters<Operations["submit"]>[0],
) => operations.submit(intent, requestId);

export const kitExecutors: AccountOperationExecutors = {
  hq: {
    sendBaseRepair: () => KIT_WRITE_REFUSAL,
    reportAddressChange: async () => {},
    submit: refuseKitWrite,
    submitGitCandidate: submitWithoutCredential,
    submitChatLink: submitWithoutCredential,
  },
  zerops: { submit: refuseKitWrite, readProcessesAfresh: () => Promise.resolve(null) },
};

function withEvidence(evidence: FlowEvidence, view: ReactElement): ReactElement {
  const { addMateTo, arrivals = [], atomSeeds, viewer, running } = evidence;
  if (addMateTo !== undefined) useNewMateDialog.getState().ask(addMateTo);
  // Every state says what is open in Express, so a state swapped in place never keeps another's.
  useExpressOpen.getState().work(evidence.expressWorking ?? null);
  if (evidence.rightPanels !== undefined) {
    const panels = evidence.rightPanels;
    useRightPanelStore.setState((store) => ({ byThreadKey: { ...store.byThreadKey, ...panels } }));
  }
  const candidates =
    atomSeeds?.candidates ??
    (arrivals.some((arrival) => arrival.candidates !== undefined) ? UNREAD_CANDIDATES : undefined);
  const seeds = [
    ...(atomSeeds?.mates === undefined ? [] : [[zeropsMatesAtom, atomSeeds.mates] as const]),
    ...(atomSeeds?.people === undefined ? [] : [[hqPeopleAtom, atomSeeds.people] as const]),
    ...(candidates === undefined ? [] : [[allCandidateListingAtom, candidates] as const]),
    ...(atomSeeds?.appChanges === undefined
      ? []
      : [[shownHqAppChangesAtom, atomSeeds.appChanges] as const]),
    ...(atomSeeds?.projects === undefined
      ? []
      : [[environmentProjects.projectsAtom, atomSeeds.projects] as const]),
    ...(atomSeeds?.crews ?? []).map(
      ([environmentId, value]) =>
        [
          zeropsFeeds.crew({ environmentId, input: {} }),
          {
            state: "known" as const,
            value,
            asOf: { ordinal: 1, atMs: 0 },
            coverage: "complete" as const,
            freshness: { kind: "settled" as const },
          },
        ] as const,
    ),
    ...(evidence.threads ?? []).map(
      ({ environmentId, thread }) =>
        [
          environmentThreadStateAtom(environmentId, thread.id),
          AsyncResult.success({
            ...EMPTY_ENVIRONMENT_THREAD_STATE,
            data: Option.some(thread),
            status: "live" as const,
          }),
        ] as const,
    ),
  ];
  const registry = AtomRegistry.make({ initialValues: seeds });
  const store = makeAccountStore(registry);
  const operations = accountOperations(
    store,
    registry,
    evidence.refusals === undefined && evidence.answers === undefined
      ? kitExecutors
      : answeringExecutors(evidence.refusals ?? {}, evidence.answers ?? {}),
  );
  const pictures =
    evidence.pictures === undefined ? null : drawnMateImages(store, evidence.pictures);
  let account: AccountData | null = null;
  if (evidence.account !== undefined) {
    const { orgId, commits, recoveryInvocations, usageReport, usageGroups, usageAtMs } =
      evidence.account;
    const member = evidence.viewer?.activeOrganization;
    const viewer = {
      roleCode: member?.roleCode,
      canCreateProjects: member?.canCreateProjects,
      userId: evidence.viewer?.user?.id,
    };
    for (const commit of [
      ...commits.map((commit) => withMay(commit, viewer)),
      ...liveScopes(orgId, commits),
    ])
      store.dispatch(commit);
    if (recoveryInvocations !== undefined)
      registry.set(recoveryOwnerOf(store.data).invocations, recoveryInvocations);
    account = {
      orgId,
      organization: fixtureOrganization(orgId),
      viewer: registry.get(store.data.project(platformMembership, orgId)).viewer,
      data: store.data,
      retry: ignore,
      showHq: ignore,
      moveOffers: noAccountOperation,
      logs: null,
      demandDetail: ({ family, ownerId }) => {
        if (family === "agentUsage" && usageReport !== undefined) {
          // Keep the literal report attached to the period and grouping the page asks for.
          const id = agentUsage.keyOf({ orgId, owner: ownerId });
          const query = decodeUsageQuery(ownerId);
          const land = () =>
            store.dispatch({
              kind: "baseline-commit",
              scope: `hq:${orgId}:agent-usage:${ownerId}`,
              generation: 0,
              via: "hq-stream",
              members: [id],
              rows: [
                {
                  family,
                  id,
                  value: {
                    ...usageReport,
                    groups: usageGroups?.[query.groupBy] ?? usageReport.groups,
                    query,
                  },
                  revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                },
              ],
            });
          if (usageAtMs === undefined) land();
          else setTimeout(land, usageAtMs);
        }
        return ignore;
      },
      readDetail: async () => false,
      renewHeld: ignore,
      revalidate: ignore,
      retryDetail: ignore,
      readAfresh: async () => "unanswered" as const,
      compare: noAccountOperation,
    };
    registry.set(accountReadsAtom, account);
    // A change's press is sent only while its organization's presses are observed.
    // A drawing without a browser sends none.
    if (typeof window !== "undefined") operations.observePresses(orgId, "https://hq.invalid");
    // Keep the binding through the routed state's first render, which can follow this turn.
    registry.mount(accountReadsAtom);
    registry.set(mateFeedReadsAtom, {
      data: store.data,
      hold: holdNothing,
      retry: ignore,
      onClose: store.onClose,
    });
  }
  // Mount after setting the account so the first read keeps its seed over the account it depends on.
  for (const [atom] of seeds) registry.mount<unknown>(atom);
  const session: Pick<
    ZeropsSessionValue,
    | "user"
    | "activeOrganization"
    | "status"
    | "organizationStatus"
    | "organizations"
    | "selectOrganization"
    | "signOut"
  > = {
    status: viewer.user === null ? "signed-out" : "signed-in",
    organizationStatus: viewer.activeOrganization === null ? "idle" : "selected",
    organizations: viewer.activeOrganization === null ? [] : [viewer.activeOrganization],
    selectOrganization: noSessionChange,
    signOut: noSessionChange,
    ...viewer,
  };
  return (
    <RegistryContext value={registry}>
      {/* The fixture supplies the viewer's facts. It has no session to change. */}
      <ZeropsSessionContext value={session as ZeropsSessionValue}>
        <AccountStoreContext value={account === null ? null : store}>
          <AccountDataContext value={account}>
            <AccountOperationsContext value={operations}>
              <RunningNowFixture value={running === undefined ? null : (id) => running[id] ?? []}>
                <FixtureArrivals
                  arrivals={arrivals}
                  registry={registry}
                  seeds={atomSeeds?.stopServices}
                  store={store}
                >
                  <SettingsReadHostsContext
                    value={evidence.boardPresses === true ? unsentBoard : null}
                  >
                    <ClientSettingsSeed settings={evidence.clientSettings}>
                      {pictures === null ? (
                        view
                      ) : (
                        <MateImagesContext value={pictures}>{view}</MateImagesContext>
                      )}
                    </ClientSettingsSeed>
                  </SettingsReadHostsContext>
                </FixtureArrivals>
              </RunningNowFixture>
            </AccountOperationsContext>
          </AccountDataContext>
        </AccountStoreContext>
      </ZeropsSessionContext>
    </RegistryContext>
  );
}

/** A Mate's pictures from their drawings (`FlowEvidence.pictures`), as its container would serve them. */
function drawnMateImages(store: AccountStore, pictures: Readonly<Record<string, string>>) {
  const images = makeMateImages({
    store,
    wire: {
      read: (key) => {
        const id =
          key.resource._tag === "media-file"
            ? key.resource.path
            : key.resource._tag === "attachment"
              ? key.resource.attachmentId
              : undefined;
        const svg = id === undefined ? undefined : pictures[id];
        return svg === undefined || id === undefined
          ? Effect.fail({ outcome: "definitive-refusal", message: "Image unavailable" } as const)
          : Effect.succeed({ blob: new Blob([svg], { type: "image/svg+xml" }), digest: id });
      },
      repair: () => Effect.void,
    },
  });
  return { store, images, presentations: imagePresentationsOf(store) };
}

/** The device's settings a state names, held before its view first draws. */
function ClientSettingsSeed({
  settings,
  children,
}: {
  readonly settings: ClientSettingsPatch | undefined;
  readonly children: ReactElement;
}) {
  const update = useUpdateClientSettings();
  const [held, hold] = useState(settings === undefined);
  useLayoutEffect(() => {
    if (settings === undefined) return;
    update(settings);
    hold(true);
  }, [settings, update]);
  return held ? children : null;
}

function withRouter(view: ReactElement, route: FlowRoute | undefined): ReactElement {
  const root = createRootRoute();
  const routeTree =
    route === undefined
      ? root
      : root.addChildren([
          createRoute({ getParentRoute: () => root, path: route.path, component: () => view }),
        ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [route?.entry ?? "/"] }),
  });
  // Views without a route match also render synchronously for in-process readers.
  return (
    <FixedNowContext value={NOW}>
      {route === undefined ? (
        <RouterContextProvider router={router}>{view}</RouterContextProvider>
      ) : (
        <RouterProvider router={router} />
      )}
    </FixedNowContext>
  );
}

/**
 * Give a legacy harness the same fixture account and router as a flow; a `route` where its views
 * read the route's match.
 */
export function legacyStateElement(
  view: ReactElement,
  evidence: FlowEvidence,
  route?: FlowRoute,
): ReactElement {
  return withRouter(withEvidence(evidence, view), route);
}

/** The empty roster the legacy pages use beside their own fixture facts. */
export function emptyInventoryRegistry(registry = AtomRegistry.make()): AtomRegistry.AtomRegistry {
  const store = makeAccountStore(registry);
  for (const input of liveProjects(ORG, [])) store.dispatch(input);
  registry.set(accountReadsAtom, {
    organization: fixtureOrganization(ORG),
    data: store.data,
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  return registry;
}

type FlowFrame =
  | { readonly frame: "menu" | "page" | "popover" | "toast" }
  | {
      readonly frame: "conversation";
      /** A card reaches the column's edges, as in the chat; words keep the text edge. */
      readonly edge?: "text" | "column";
    }
  | {
      readonly frame: "panel";
      /** The side-panel page it is, and whose panel it stands in. */
      readonly panel: { readonly page: HarnessPageKind; readonly mate: string };
    };

export type DesignFlow = FlowFrame & {
  readonly title: string;
  /** Every state the flow lists, in its order: the rail's rows. */
  readonly states: ReadonlyArray<FlowState<string>>;
  readonly defaultState: string;
  readonly viewFor: (
    id: string,
  ) => { readonly element: ReactElement; readonly route: FlowRoute | undefined } | undefined;
};

/** Bind each listed state to the inputs or evidence of the component the product renders. */
export function defineFlow<
  const State extends FlowState<string>,
  Props extends object,
  Kind extends string = never,
>(
  definition: FlowStates<State["id"]> & { readonly states: readonly State[] } & DecisionCoverage<
      NoInfer<State>,
      Kind
    >,
  {
    view: View,
    states,
    ...frame
  }: FlowFrame & {
    readonly view: ComponentType<Props>;
    readonly states: Readonly<Record<NoInfer<State["id"]>, Fixture<NoInfer<Props>>>>;
  },
): DesignFlow {
  const fixtures = new Map<string, Fixture<Props>>(
    definition.states.map(({ id }) => [id, states[id]]),
  );
  return {
    title: definition.title,
    states: definition.states,
    defaultState: definition.states[0].id,
    ...frame,
    viewFor(id) {
      const fixture = fixtures.get(id);
      if (fixture === undefined) return undefined;
      if (!isMountFixture(fixture)) return { element: <View {...fixture} />, route: undefined };
      const view = <View {...fixture.props} />;
      return {
        element: fixture.kind === "evidence" ? withEvidence(fixture.evidence, view) : view,
        route: fixture.route,
      };
    },
  };
}

function ToastFrame({ children }: { readonly children: ReactElement }) {
  const [ready, setReady] = useState(false);
  // A view can publish a toast on mount. Let the provider subscribe before mounting it.
  useEffect(() => setReady(true), []);
  return <ToastProvider>{ready ? children : null}</ToastProvider>;
}

/** The frame around the selected state, shared by the browser and in-process readers. */
export function stateElement(flow: DesignFlow, id: string): ReactElement {
  const state = flow.viewFor(id);
  const content = state?.element ?? <StatusPage title={`no state ${id}`} />;
  const frame = (
    <div className={FRAMES[flow.frame]} data-kit-state={id}>
      {flow.frame === "panel" ? (
        <HarnessPage page={flow.panel.page}>{content}</HarnessPage>
      ) : flow.frame === "menu" ? (
        <SidebarProvider className="h-full" style={{ "--sidebar-width": "435px" } as CSSProperties}>
          <Sidebar collapsible="none">{content}</Sidebar>
        </SidebarProvider>
      ) : flow.frame === "conversation" ? (
        <div
          className={cn("mx-auto w-full min-w-0 max-w-3xl", flow.edge !== "column" && TEXT_EDGE)}
        >
          {content}
        </div>
      ) : flow.frame === "toast" ? (
        <ToastFrame>{content}</ToastFrame>
      ) : (
        content
      )}
    </div>
  );
  return withRouter(frame, state?.route);
}

/** The rail's runs: consecutive states sharing a group fold together; ungrouped ones stand alone. */
function railGroups(
  states: ReadonlyArray<FlowState<string>>,
): ReadonlyArray<{ readonly group: string | undefined; readonly states: FlowState<string>[] }> {
  const runs: { group: string | undefined; states: FlowState<string>[] }[] = [];
  for (const state of states) {
    const last = runs.at(-1);
    if (last !== undefined && last.group === state.group) last.states.push(state);
    else runs.push({ group: state.group, states: [state] });
  }
  return runs;
}

/** The rail's address for a state: the page's own query with `state` swapped. */
function stateSearch(id: string): string {
  const params = new URLSearchParams(location.search);
  params.set("state", id);
  return `?${params.toString()}`;
}

/**
 * The browser page of a flow: its states listed in a narrow rail on the left, the one shown lit,
 * and that state's frame beside it. A press on a row swaps the state in place and keeps the
 * address. `?bare=1` draws the frame alone, as a reader or a look sees it.
 */
function FlowPage({ flow, initial }: { readonly flow: DesignFlow; readonly initial: string }) {
  const [id, setId] = useState(initial);
  useEffect(() => {
    const back = () =>
      setId(new URLSearchParams(location.search).get("state") ?? flow.defaultState);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [flow]);
  // On a phone the rail is one scrolling row: the state shown is brought into it, so its name
  // is in sight from the first frame.
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    rail.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [id]);
  return (
    <div className="flex min-h-dvh min-w-0 max-md:flex-col">
      <nav
        ref={rail}
        aria-label="States"
        className="shrink-0 border-border bg-sidebar text-sidebar-foreground max-md:border-b md:sticky md:top-0 md:h-dvh md:w-56 md:self-start md:overflow-y-auto md:border-e"
      >
        <p className="m-0 px-3 pt-3 pb-1 font-medium text-caption text-muted-foreground">
          {flow.title}
        </p>
        {railGroups(flow.states).map(({ group, states }) => {
          const rows = (
            <ul className="m-0 flex list-none gap-0.5 p-1.5 max-md:overflow-x-auto md:flex-col">
              {states.map((state) => (
                <li className="shrink-0" key={state.id}>
                  <Button
                    aria-current={state.id === id ? "page" : undefined}
                    className="w-full flex-col items-start gap-0 whitespace-normal text-start"
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
                        return;
                      event.preventDefault();
                      history.pushState(null, "", stateSearch(state.id));
                      setId(state.id);
                    }}
                    render={<a href={stateSearch(state.id)} />}
                    size="sm"
                    variant="sidebar"
                  >
                    <span className="block font-mono text-2xs">{state.id}</span>
                    <span className="block font-normal text-caption leading-4 max-md:hidden">
                      {state.label}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          );
          if (group === undefined) return <Fragment key={states[0]?.id}>{rows}</Fragment>;
          return (
            <details
              className="group/rail"
              key={group}
              open={states.some((state) => state.id === id) ? true : undefined}
            >
              <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-1.5 font-medium text-caption text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground transition-transform group-open/rail:rotate-90"
                />
                {group}
                <span className="text-muted-foreground tabular-nums">{states.length}</span>
              </summary>
              {rows}
            </details>
          );
        })}
      </nav>
      <div className="min-w-0 flex-1" key={id}>
        {stateElement(flow, id)}
      </div>
    </div>
  );
}

/** What the browser draws for a flow's page: the rail and the state, or the state alone (`?bare=1`). */
export function pageElement(flow: DesignFlow, id: string): ReactElement {
  if (new URLSearchParams(location.search).get("bare") === "1") return stateElement(flow, id);
  return <FlowPage flow={flow} initial={id} />;
}

/**
 * A flow's conversation with the runs its entries tell, as the engine hands a Mate's conversation
 * them: `timelineOf` finds the timeline in the view's props.
 */
export function withRunCards<Props extends object>(
  View: ComponentType<Props>,
  timelineOf: (props: Props) => HarnessTimeline,
): ComponentType<
  Props & { readonly givenRunCards?: ComponentProps<typeof GivenRunCards>["value"] }
> {
  // A fixture may give its runs outright (`givenRunCards`), as the engine records them.
  return function WithRunCards({
    givenRunCards,
    ...rest
  }: Props & { readonly givenRunCards?: ComponentProps<typeof GivenRunCards>["value"] }) {
    const props = rest as Props;
    return (
      <GivenRunCards value={givenRunCards ?? harnessRunCards(timelineOf(props))}>
        <View {...props} />
      </GivenRunCards>
    );
  };
}
