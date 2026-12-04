import { RegistryContext } from "@effect/atom-react";
import {
  accountReadsAtom,
  agentUsage,
  changeMetadataScope,
  changeReadId,
  changeReadOwner,
  makeAccountStore,
  mateFeedId,
  mateFeedReadsAtom,
  mateFeedScope,
  pictureId,
  pictureScope,
  shownHqAppChangesAtom,
  type AccountStore,
  type OperationExecutor,
  type OperationInput,
  type Operations,
} from "@t3tools/client-runtime/data";
import {
  AVAILABLE_CONNECTION_STATE,
  RelayConnectionTarget,
  type ConnectionCatalogEntry,
} from "@t3tools/client-runtime/connection";
import { fixtureOrganization } from "@t3tools/client-runtime/data/fixtures";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@t3tools/client-runtime/state/threads";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { initialContainer, initialEnvironment } from "@t3tools/client-runtime/zerops/environments";
import { ZeropsServiceId } from "@t3tools/client-runtime/zerops/data";
import type { StopService } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";
import {
  AuthOrchestrationOperateScope,
  DEFAULT_SERVER_SETTINGS,
  UsageReportQuery,
  type EnvironmentId,
  type MessageAbout,
  type OrchestrationThread,
  type OrchestrationThreadActivity,
  type ScopedThreadRef,
  type ServerConfig,
  type UsageReport,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";
import {
  attachmentPath,
  type AttachmentLink,
  type ChangeMetadataResponse,
} from "@t3tools/shared/hqChanges";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
  RouterProvider,
} from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { ComponentProps, ComponentType, CSSProperties, ReactElement } from "react";

import {
  ComposerPromptEditor,
  type ComposerPromptEditorHandle,
} from "~/components/ComposerPromptEditor";
import { RightPanelPage } from "~/components/RightPanelPage";
import { PreviewPanelShell } from "~/components/RightPanelShell";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { ComposerDraftAbout } from "~/components/chat/ChatMessageAbout";
import { ConversationTitlebarControls } from "~/components/chat/ConversationTitlebarControls";
import { PanelLayoutControls } from "~/components/chat/PanelLayoutControls";
import { UserTimelineRow } from "~/components/chat/TimelineMessageRows";
import { TEXT_EDGE } from "~/components/chat/runTray";
import { TimelineRowCtx, type TimelineRowSharedState } from "~/components/chat/timelineContext";
import { Sidebar, SidebarProvider } from "~/components/ui/sidebar";
import { StatusPage } from "~/components/ui/status-page";
import { ToastProvider } from "~/components/ui/toast";
import { WorkPage } from "~/components/zerops/work/WorkPage";
import { useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { environmentCatalog } from "~/connection/catalog";
import { cn } from "~/lib/utils";
import { resolveRightPanelAvailability } from "~/rightPanelKinds";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { deriveTimelineEntries } from "~/session-logic";
import { environmentThreadStateAtom } from "~/state/threads";
import type { ChatMessage } from "~/types";
import { AccountDataContext, AccountStoreContext, type AccountData } from "~/zerops/accountData";
import { bindAccountFlow } from "~/zerops/accountForge";
import {
  accountOperations,
  AccountOperationsContext,
  type AccountOperationExecutors,
} from "~/zerops/accountOperations";
import { RunningNowFixture } from "~/zerops/activity/useRunningNow";
import { askInComposer } from "~/zerops/askMateComposer";
import type { ZeropsMateDirectory } from "~/zerops/mateIdentities";
import { useNewMateDialog } from "~/zerops/newMate";
import { OpenInMatePanelContext } from "~/zerops/openInMatePanel";
import { useDraftAddresses } from "~/zerops/useDraftAddresses";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import { allCandidateListingAtom } from "~/zerops/useZeropsCandidates";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { FixedNowContext } from "~/zerops/useNowMs";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";

import { NOW } from "./time.fixtures";

interface FlowState<Id extends string> {
  readonly id: Id;
  readonly label: string;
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
        readonly kind: "baseline-commit" | "delivery" | "membership" | "rows" | "stream" | "access";
      }
    >
  | OperationInput;

export interface FlowEvidence {
  readonly viewer: Pick<ZeropsSessionValue, "user" | "activeOrganization"> &
    Partial<Pick<ZeropsSessionValue, "status" | "organizationStatus">>;
  readonly account?: {
    readonly orgId: string;
    readonly commits: ReadonlyArray<StoreCommit>;
    /** Reads that reach the same account after the surface's first paint. */
    readonly arriving?: ReadonlyArray<StoreCommit>;
    readonly usageReport?: Omit<UsageReport, "query">;
  };
  readonly atomSeeds?: {
    readonly mates?: ZeropsMateDirectory;
    readonly candidates?: Atom.Type<typeof allCandidateListingAtom>;
    readonly connectedEnvironments?: ReadonlyArray<ConnectionCatalogEntry>;
    readonly appChanges?: Atom.Type<typeof shownHqAppChangesAtom>;
    readonly stopServices?: Readonly<
      Record<
        string,
        Omit<Extract<Shown<never>, { state: "known" }>, "value"> & {
          readonly services: ReadonlyArray<
            Omit<StopService, "service"> & { readonly serviceId: string }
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
    entries: deriveTimelineEntries(messages, [], [], [], entries),
  };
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

export function fixtureMateAgentAuth(
  environmentId: EnvironmentId,
  snapshot: ZeropsAgentAuthSnapshot,
): StoreCommit {
  return fixtureMateFeed(environmentId, {
    family: "mateAgentAuth",
    value: { snapshot, observedAtMs: 0 },
  });
}

type FeedRow = Extract<StoreCommit, { kind: "baseline-commit" }>["rows"][number];
type FixtureMateFeedFamily = "mateAgentAuth" | "mateServerConfig" | "mateClientSession";
type FixtureMateFeedRow = {
  [F in FixtureMateFeedFamily]: Omit<Extract<FeedRow, { family: F }>, "id" | "revision">;
}[FixtureMateFeedFamily];

function fixtureMateFeed(environmentId: EnvironmentId, row: FixtureMateFeedRow): StoreCommit {
  const key = { family: row.family, environmentId, input: {} };
  const id = mateFeedId(key);
  return {
    kind: "baseline-commit",
    scope: mateFeedScope(key),
    generation: 0,
    via: "mate-direct",
    members: [id],
    rows: [{ ...row, id, revision: { kind: "mate-link", sequence: 1 } }],
  };
}

export function fixtureMateAgentSettings(seed: Omit<ServerConfig, "settings">) {
  const config: ServerConfig = { ...seed, settings: DEFAULT_SERVER_SETTINGS };
  const { environmentId } = config.environment;
  return [
    fixtureMateFeed(environmentId, {
      family: "mateServerConfig",
      value: {
        snapshot: { config, latestEvent: { version: 1, type: "snapshot", config }, source: "live" },
        observedAtMs: 0,
      },
    }),
    fixtureMateFeed(environmentId, {
      family: "mateClientSession",
      value: {
        snapshot: {
          authenticated: true,
          auth: config.auth,
          scopes: [AuthOrchestrationOperateScope],
        },
        observedAtMs: 0,
      },
    }),
  ];
}

export function fixtureRelayEnvironment(
  environmentId: EnvironmentId,
  label: string,
): ConnectionCatalogEntry {
  return { target: new RelayConnectionTarget({ environmentId, label }), profile: Option.none() };
}

export function fixtureChangeMetadata(orgId: string, value: ChangeMetadataResponse): StoreCommit {
  const { appId, repo, number } = value.change;
  const owner = changeReadOwner({ link: { appId, repo, number } });
  const id = changeReadId(orgId, owner);
  return {
    kind: "baseline-commit",
    scope: changeMetadataScope(orgId, owner),
    generation: 0,
    via: "hq-stream",
    members: [id],
    rows: [
      {
        family: "hqChangeMetadata",
        id,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value,
      },
    ],
  };
}

const noPanelAction = () => {};
const workConversationAvailability = resolveRightPanelAvailability({
  projectOpen: true,
  gitRepo: true,
  serverThread: true,
  zeropsPanel: "available",
  crewStatus: null,
  matePersona: false,
});

export function FixtureWorkConversation({
  threadRef,
  groupId,
  addresses,
  children,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly groupId: string;
  readonly addresses: Parameters<typeof useDraftAddresses>[2];
  readonly children: (props: {
    readonly panelOpen: boolean;
    readonly closedPanelControls: ReactElement | null;
    readonly changes: ReturnType<typeof useHeldHqAppDetail>["changes"];
  }) => ReactElement;
}) {
  const panel = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef),
  );
  const surface = panel.isOpen
    ? panel.surfaces.find(({ id }) => id === panel.activeSurfaceId)
    : undefined;
  const { changes } = useHeldHqAppDetail(groupId);
  const resolveDraftAddress = useDraftAddresses(threadRef, groupId, addresses, changes, []);
  useLayoutEffect(() => {
    const panels = useRightPanelStore.getState();
    panels.closeAllSurfaces(threadRef);
    panels.close(threadRef);
  }, [threadRef]);

  const controls = (
    <ConversationTitlebarControls
      rightPanelOpen={panel.isOpen}
      shouldUseRightPanelSheet={false}
      rightPanelMaximized={false}
      toggleRightPanelMaximized={noPanelAction}
      panelToggleControls={
        <PanelLayoutControls
          showTerminalControl={false}
          terminalAvailable={false}
          terminalOpen={false}
          terminalShortcutLabel={null}
          rightPanelAvailable
          rightPanelOpen={panel.isOpen}
          rightPanelShortcutLabel={null}
          liveAgentCount={0}
          onToggleTerminal={noPanelAction}
          onToggleRightPanel={() => useRightPanelStore.getState().toggleVisibility(threadRef)}
        />
      }
    />
  );
  return (
    <main className="relative flex min-w-0 flex-1">
      <ServiceBrowserScope
        addresses={addresses}
        className="flex min-w-0 flex-1"
        resolveDraftAddress={resolveDraftAddress}
        threadRef={threadRef}
      >
        {children({
          panelOpen: panel.isOpen,
          closedPanelControls: panel.isOpen ? null : controls,
          changes,
        })}
      </ServiceBrowserScope>
      {panel.isOpen ? (
        <>
          {controls}
          <RightPanelTabs
            activeSurfaceId={panel.activeSurfaceId}
            availability={workConversationAvailability}
            liveAgentCount={0}
            mode="inline"
            onActivate={({ id }) => useRightPanelStore.getState().activateSurface(threadRef, id)}
            onAdd={noPanelAction}
            onAddTerminal={noPanelAction}
            onCloseAllSurfaces={() => useRightPanelStore.getState().closeAllSurfaces(threadRef)}
            onCloseOtherSurfaces={noPanelAction}
            onCloseSurface={({ id }) => useRightPanelStore.getState().closeSurface(threadRef, id)}
            onCloseSurfacesToRight={noPanelAction}
            onCopyFilePath={noPanelAction}
            pendingSurfaceIds={new Set()}
            surfaces={panel.surfaces}
            terminalLabelsById={new Map()}
            widthStorageKey="mate:design:work-mount-width"
          >
            {surface?.kind === "work" ? <WorkPage target={surface} threadRef={threadRef} /> : null}
          </RightPanelTabs>
        </>
      ) : null}
    </main>
  );
}

/** A description's link and the account read that answers it. */
export function fixtureChangePicture(orgId: string, link: AttachmentLink, blob: Blob) {
  const key = { orgId, link };
  const id = pictureId(key);
  const read = {
    kind: "baseline-commit",
    scope: pictureScope(key),
    generation: 0,
    via: "hq-stream",
    members: [id],
    rows: [
      {
        family: "hqPicture",
        id,
        value: blob,
        revision: { kind: "hq", incarnation: id, revision: 1 },
      },
    ],
  } satisfies StoreCommit;
  return { path: attachmentPath(link.appId, link.repo, link.number, link.id), read };
}

/** Mount the editor on a fixture conversation's own draft. */
export function FixtureDraftEditor({
  thread,
  about,
  prompt,
  placeholder,
}: {
  readonly thread: ScopedThreadRef;
  readonly about: MessageAbout;
  readonly prompt: string;
  readonly placeholder: string;
}) {
  const draft = useComposerThreadDraft(thread);
  const editorRef = useRef<ComposerPromptEditorHandle>(null);
  const [cursor, setCursor] = useState(prompt.length);
  useEffect(() => {
    const drafts = useComposerDraftStore.getState();
    askInComposer(thread, "", false, undefined, about);
    drafts.setPrompt(thread, prompt);
    drafts.takeFocusRequest(thread);
    return () => drafts.clearComposerContent(thread);
  }, [thread, about, prompt]);
  return (
    <>
      <ComposerDraftAbout
        about={draft.about}
        target={thread}
        environmentId={thread.environmentId}
        editorRef={editorRef}
      />
      <ComposerPromptEditor
        editorRef={editorRef}
        ariaLabel="Message"
        value={draft.prompt}
        cursor={cursor}
        terminalContexts={[]}
        skills={[]}
        disabled={false}
        placeholder={placeholder}
        onRemoveTerminalContext={ignore}
        onChange={(next, nextCursor) => {
          useComposerDraftStore.getState().setPrompt(thread, next);
          setCursor(nextCursor);
        }}
        onPaste={ignore}
      />
    </>
  );
}

export function FixtureUserMessage({
  shared,
  row,
}: {
  readonly shared: TimelineRowSharedState;
  readonly row: ComponentProps<typeof UserTimelineRow>["row"];
}) {
  return (
    <TimelineRowCtx value={shared}>
      <UserTimelineRow row={row} />
    </TimelineRowCtx>
  );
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

interface ArrivalFixture<Props extends object> {
  readonly kind: "arrival";
  readonly initial: Props;
  readonly props: Props;
  readonly route?: FlowRoute;
}

type MountFixture<Props extends object> =
  | EvidenceFixture<Props>
  | RouteFixture<Props>
  | ArrivalFixture<Props>;
type Fixture<Props extends object> = Props | MountFixture<Props>;

function isMountFixture<Props extends object>(
  fixture: Fixture<Props>,
): fixture is MountFixture<Props> {
  return (
    "kind" in fixture &&
    "props" in fixture &&
    ((fixture.kind === "evidence" && "evidence" in fixture) ||
      (fixture.kind === "route" && "route" in fixture) ||
      (fixture.kind === "arrival" && "initial" in fixture))
  );
}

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

const decodeUsageQuery = Schema.decodeUnknownSync(Schema.fromJsonString(UsageReportQuery));
const noAccountOperation = async () => {
  throw new Error("The design mount has no account connection.");
};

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
    submit: refuseKitWrite,
    submitGitCandidate: submitWithoutCredential,
    submitChatLink: submitWithoutCredential,
  },
  zerops: { submit: refuseKitWrite },
};

function FixtureAccountArrival({
  store,
  commits,
  children,
}: {
  readonly store: AccountStore;
  readonly commits: ReadonlyArray<StoreCommit>;
  readonly children: ReactElement;
}) {
  useAfterPaint(() => {
    for (const commit of commits) store.dispatch(commit);
  });
  return children;
}

function withEvidence(evidence: FlowEvidence, view: ReactElement): ReactElement {
  const { addMateTo, atomSeeds, viewer, running } = evidence;
  const connected = atomSeeds?.connectedEnvironments;
  if (addMateTo !== undefined) useNewMateDialog.getState().ask(addMateTo);
  const seeds = [
    ...(connected === undefined
      ? []
      : [
          [
            environmentCatalog.catalogValueAtom,
            {
              isReady: true,
              entries: new Map(connected.map((entry) => [entry.target.environmentId, entry])),
            },
          ] as const,
          ...connected.map(
            ({ target }) =>
              [
                environmentCatalog.stateAtom(target.environmentId),
                AsyncResult.success({
                  ...AVAILABLE_CONNECTION_STATE,
                  desired: true,
                  network: "online",
                  phase: "connected",
                }),
              ] as const,
          ),
        ]),
    ...(atomSeeds?.mates === undefined ? [] : [[zeropsMatesAtom, atomSeeds.mates] as const]),
    ...(atomSeeds?.candidates === undefined
      ? []
      : [[allCandidateListingAtom, atomSeeds.candidates] as const]),
    ...(atomSeeds?.appChanges === undefined
      ? []
      : [[shownHqAppChangesAtom, atomSeeds.appChanges] as const]),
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
  const operations = accountOperations(store, registry, kitExecutors);
  let account: AccountData | null = null;
  if (evidence.account !== undefined) {
    const { orgId, commits, usageReport } = evidence.account;
    for (const commit of commits) store.dispatch(commit);
    account = {
      orgId,
      organization: fixtureOrganization(orgId),
      data: store.data,
      retry: ignore,
      showHq: ignore,
      readNavigation: noAccountOperation,
      moveOffers: noAccountOperation,
      logs: null,
      demandDetail: ({ family, ownerId }) => {
        if (family === "agentUsage" && usageReport !== undefined) {
          // Keep the literal report attached to the period and grouping the page asks for.
          const id = agentUsage.keyOf({ orgId, owner: ownerId });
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
                value: { ...usageReport, query: decodeUsageQuery(ownerId) },
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
              },
            ],
          });
        }
        return ignore;
      },
      readDetail: async () => false,
      renewHeld: ignore,
      revalidate: ignore,
      retryDetail: ignore,
      compare: noAccountOperation,
    };
    registry.set(accountReadsAtom, account);
    // Keep the binding through the routed state's first render, which can follow this turn.
    registry.mount(accountReadsAtom);
    registry.set(mateFeedReadsAtom, {
      data: store.data,
      hold: holdNothing,
      revalidate: ignore,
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
  const arriving = evidence.account?.arriving;
  return (
    <RegistryContext value={registry}>
      {/* The fixture supplies the viewer's facts. It has no session to change. */}
      <ZeropsSessionContext value={session as ZeropsSessionValue}>
        <AccountDataContext value={account}>
          <AccountStoreContext value={store}>
            <AccountOperationsContext value={operations}>
              <OpenInMatePanelContext value={ignore}>
                <RunningNowFixture value={running === undefined ? null : (id) => running[id] ?? []}>
                  <FixtureStopServices seeds={atomSeeds?.stopServices}>
                    {arriving === undefined ? (
                      view
                    ) : (
                      <FixtureAccountArrival commits={arriving} store={store}>
                        {view}
                      </FixtureAccountArrival>
                    )}
                  </FixtureStopServices>
                </RunningNowFixture>
              </OpenInMatePanelContext>
            </AccountOperationsContext>
          </AccountStoreContext>
        </AccountDataContext>
      </ZeropsSessionContext>
    </RegistryContext>
  );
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

type FlowFrame =
  | { readonly frame: "menu" | "page" | "conversation" | "popover" | "toast" }
  | {
      readonly frame: "panel";
      readonly panel: Omit<ComponentProps<typeof RightPanelPage>, "children">;
      /** The width when the panel stands in its sheet. */
      readonly sheetWidth?: number;
    };

function useAfterPaint(callback: () => void) {
  const arrive = useEffectEvent(callback);
  useEffect(() => {
    let delivery: number | undefined;
    const first = requestAnimationFrame(() => {
      delivery = requestAnimationFrame(() => arrive());
    });
    return () => {
      cancelAnimationFrame(first);
      if (delivery !== undefined) cancelAnimationFrame(delivery);
    };
  }, []);
}

/** Deliver the fixture's second set of inputs after the browser paints the first. */
function FixtureArrival<Props extends object>({
  view: View,
  initial,
  props,
}: {
  readonly view: ComponentType<Props>;
  readonly initial: Props;
  readonly props: Props;
}) {
  const [arrived, setArrived] = useState(false);
  useAfterPaint(() => setArrived(true));
  return <View {...(arrived ? props : initial)} />;
}

export type DesignFlow = FlowFrame & {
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
    defaultState: definition.states[0].id,
    ...frame,
    viewFor(id) {
      const fixture = fixtures.get(id);
      if (fixture === undefined) return undefined;
      if (!isMountFixture(fixture)) return { element: <View {...fixture} />, route: undefined };
      const view =
        fixture.kind === "arrival" ? (
          <FixtureArrival key={id} view={View} initial={fixture.initial} props={fixture.props} />
        ) : (
          <View {...fixture.props} />
        );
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
  const sheetWidth = flow.frame === "panel" ? flow.sheetWidth : undefined;
  const frame = (
    <div
      className={FRAMES[flow.frame]}
      data-kit-state={id}
      style={
        sheetWidth === undefined
          ? undefined
          : { width: sheetWidth, maxWidth: "100%", marginInlineStart: "auto" }
      }
    >
      {flow.frame === "panel" ? (
        <PreviewPanelShell
          mode={sheetWidth === undefined ? "inline" : "sheet"}
          widthStorageKey="mate:design:panel-width"
        >
          <RightPanelPage {...flow.panel}>{content}</RightPanelPage>
        </PreviewPanelShell>
      ) : flow.frame === "menu" ? (
        <SidebarProvider className="h-full" style={{ "--sidebar-width": "435px" } as CSSProperties}>
          <Sidebar collapsible="none">{content}</Sidebar>
        </SidebarProvider>
      ) : flow.frame === "conversation" ? (
        <div className={cn("mx-auto w-full min-w-0 max-w-3xl", TEXT_EDGE)}>{content}</div>
      ) : flow.frame === "toast" ? (
        <ToastFrame>{content}</ToastFrame>
      ) : (
        content
      )}
    </div>
  );
  return withRouter(frame, state?.route);
}
