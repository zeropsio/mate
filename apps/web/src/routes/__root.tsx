import { BrowserNotices } from "../components/zerops/browsers/BrowserNotices";
import { kind as browserKeyKind } from "@t3tools/client-runtime/zerops/browserKey";
import { useOfficialHq } from "~/zerops/accountHq";
import { useNewBrowsers } from "~/zerops/browsers";
import { closedBrowserCode } from "~/zerops/keptSessions";

import { RecoveryOutcomeStatus } from "../components/zerops/RecoveryOutcomes";
import { BirthDeletionOutcomes } from "../components/zerops/BirthDeletionOutcomes";
import { AgentAdmissionComposition } from "../zerops/AgentAdmissionComposition";
import { ConversationOpeningProvider } from "~/components/chat/ConversationOpeningStage";
import { useMateHandOverDestination } from "~/zerops/useMateHandOverDestination";
import { useMateOfflineSince, useLastKnownMateWords } from "../zerops/useMenuMateReadings";
import { useMateHeld } from "../zerops/accountEnvironments";
import { recoveryNotice, mateProjectUnavailable } from "@t3tools/client-runtime/data";
import { EnvironmentId, type ServerLifecycleWelcomePayload } from "@t3tools/contracts";
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import {
  MATE_VOICE_QUIET_MS,
  MATE_VOICE_SLOW_MS,
  type Reachability,
  reachabilityCountsDown,
  routeGatePhrase,
  selectRouteGate,
  type MateVoice,
} from "@t3tools/client-runtime/zerops/environments";
import { idleAfterFirstScreen } from "~/lib/firstScreen";
import { useTabShown } from "~/zerops/browserSignals";
import { useHeldFor } from "~/zerops/useHeldFor";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  Link,
  Outlet,
  createRootRoute,
  type ErrorComponentProps,
  useLocation,
  useSearch,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { APP_BASE_NAME, APP_DISPLAY_NAME, APP_STAGE_LABEL } from "../branding";
import { resolveServerBackedAppDisplayName } from "../branding.logic";
import { AppSidebarLayout, BrowserOverAppHost } from "../components/AppSidebarLayout";
import { Loading } from "../components/ui/loading";
import { CommandPalette } from "../components/CommandPalette";
import { ConfirmDialogHost } from "../components/ConfirmDialogHost";
import { DoomHost } from "../components/doom/DoomHost";
import { ProviderUpdatePrimaryNotification } from "../components/ProviderUpdatePrimaryNotification";
import { ThreadNotificationCoordinator } from "../components/ThreadNotificationCoordinator";
import { ZeropsHostedLanding } from "../components/zerops/landing/ZeropsHostedLanding";
import { ZeropsNewMateHost } from "../components/zerops/ZeropsNewMateHost";
import { ZeropsOrganizationChoicePage } from "../components/zerops/ZeropsOrganizationScope";
import { PlaceSheetHost } from "../components/zerops/PlaceSheetHost";
import { ZeropsNewProjectCleanup } from "../components/zerops/ZeropsNewProjectHost";
import { ChiefSetupHost } from "../components/zerops/chief/ChiefSetupHost";
import { Button } from "../components/ui/button";
import { Failure } from "../components/ui/failure";
import { CallSightNotice } from "../zerops/voice/call/CallSightNotice";
import { AnchoredToastProvider, ToastProvider } from "../components/ui/toast";
import { resolveAndPersistPreferredEditor } from "../editorPreferences";
import { applyAppearanceFontVariables } from "~/appearanceFonts";
import { applyAppearanceContrast } from "~/appearanceContrast";
import { useClientSettings } from "../hooks/useSettings";
import { syncBrowserChromeTheme } from "../hooks/useTheme";
import { configureClientTracing } from "../observability/clientTracing";
import type { AuthGateState } from "../environments/primary/auth";
import { shellEnvironment } from "../state/shell";
import { useAtomValue } from "@effect/atom-react";
import { useAtomCommand } from "../state/use-atom-command";
import { useEnvironments, usePrimaryEnvironment } from "../state/environments";
import {
  primaryServerConfigAtom,
  primaryServerConfigEventAtom,
  primaryServerWelcomeAtom,
  serverEnvironment,
} from "../state/server";
import { setActiveEnvironmentId, useActiveEnvironmentId } from "../state/entities";
import {
  createKeybindingsUpdateToastController,
  type KeybindingsUpdateToastController,
} from "../components/KeybindingsUpdateToast.logic";
import { countDoorEnvironments, resolveDoor } from "./-door";
import { resolveZeropsAccountGate } from "./-accountGate";
import {
  useEnvironmentReachability,
  useOpenMateFromRouter,
  useRouteConversation,
  useRouteGateInputs,
} from "./-environmentTargets";
import { useShownThreadShell } from "../zerops/aheadConversation";
import { deletionNotice, mateNoticeVoice, settlesQuietly } from "../zerops/mateNoticeVoice";
import { useDeletionWaitsOnName } from "../zerops/useZeropsMateOwners";
import { stageOpens } from "../zerops/mateOpeningStage";
import { LazyLinkStage } from "../components/zerops/MateLinkStageLazy";
import { RouteStandIn } from "../components/zerops/RouteStandIn";
import { OpenMateRouteProvider, useOpenMate } from "../threadRoutes";
import { RouteGateView } from "./-routeGate";
import { staleChunkRecovery } from "../lib/staleChunk";
import { installMateDiagnostics } from "~/zerops/diagnostics";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useZeropsMate, useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import { validatePipelineSearch } from "~/zerops/pipelineSearch";
import { PipelineDialogHost } from "~/components/zerops/pipeline/PipelineDialogHost";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { Text } from "~/components/ui/text";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

const NO_ENVIRONMENT = EnvironmentId.make("none");
const SILENT_VOICE: MateVoice = { surface: "none" };
const READY: Reachability = { kind: "ready", notice: null };
const SILENT_STAGE = { surface: "stage", text: null, actions: [], processes: false } as const;

// At boot, before the first route renders: every emit point writes from then on.
installMateDiagnostics();

export const Route = createRootRoute({
  beforeLoad: () => ({ authGateState: { status: "hosted-static" } as AuthGateState }),
  // Every page carries the pipeline dialog's address (`zerops/pipelineSearch.ts`).
  validateSearch: validatePipelineSearch,
  component: RootRoute,
  // The whole page's wait (a route's guard holds every route above it): nothing drawn into #root,
  // so index.html's frame stands (`bootFrame.ts`) — never a "Loading…" in place of the app.
  pendingComponent: RootRoutePending,
  errorComponent: RootRouteErrorView,
  notFoundComponent: RootRouteNotFoundView,
  head: () => ({
    meta: [{ name: "title", content: APP_DISPLAY_NAME }],
  }),
});

/**
 * A navigation under way, from the press until the next page draws: the page being left stays as
 * it is and the window says it is busy, so the old page is never read as the new one's answer.
 * It paints nothing and takes no press.
 */
function NavigationPending() {
  const pending = useRouterState({ select: (state) => state.status === "pending" });
  if (!pending) return null;
  return <Loading className="pointer-events-none fixed inset-0" label="The page" shape="room" />;
}

function RootRoutePending() {
  return null;
}

function RootRouteNotFoundView() {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <h1 className="text-title font-medium text-foreground">Page not found</h1>
        <Text render={<p />} variant="description">
          This link doesn't point to a page in {APP_DISPLAY_NAME}. Go home to choose a project or
          start a conversation.
        </Text>
        <Button render={<Link to="/" replace />}>Go home</Button>
      </div>
    </main>
  );
}

function RootRoute() {
  return (
    <>
      <RootRouteView />
      <NavigationPending />
    </>
  );
}

function RootRouteView() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { status: zeropsSessionStatus } = useZeropsSession();
  const accountGate = resolveZeropsAccountGate({ pathname, status: zeropsSessionStatus });
  if (accountGate === "pre-account") return <Outlet />;
  if (accountGate === "auth-only") return <ZeropsHostedLanding />;
  return <SignedInOpenMate />;
}

/** Its code loads once the first screen stands; a failed load reads nothing ahead. */
function useConversationsAhead(): ReactNode {
  const [ahead, setAhead] = useState<ReactNode>(null);
  useEffect(() => {
    idleAfterFirstScreen(() => {
      void import("../zerops/ConversationsAhead").then(
        ({ ConversationsAhead }) => setAhead(<ConversationsAhead />),
        () => undefined,
      );
    });
  }, []);
  return ahead;
}

function SignedInOpenMate() {
  const openMate = useOpenMateFromRouter();
  const conversationsAhead = useConversationsAhead();
  return (
    <OpenMateRouteProvider value={openMate}>
      <SignedInRootRouteView />
      {conversationsAhead}
    </OpenMateRouteProvider>
  );
}

function SignedInRootRouteView() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { authGateState } = Route.useRouteContext();
  const { environments } = useEnvironments();
  const door = resolveDoor(authGateState, {
    pathname,
    environmentCount: countDoorEnvironments(environments),
  });
  const { organizationStatus } = useZeropsSession();
  const primaryEnvironmentAuthenticated = door.session === "authenticated";
  const openMate = useOpenMate();
  const routeEnvironmentId = openMate.draftId === null ? openMate.environmentId : null;
  const draftEnvironmentId = openMate.draftId === null ? null : openMate.environmentId;
  const gateInputs = useRouteGateInputs(
    door.shell === "bare" ? null : routeEnvironmentId,
    openMate,
  );
  // A draft names no environment in its address, so no route lease holds its Mate: the draft holds
  // it instead, or a Mate left for a while is parked under it and never comes back — its sign-in
  // inert, its models never read, after a reload too. A link to a Mate's providers names it in its
  // search, no conversation: the link holds it the same, so the page dials the Mate it names.
  const linkedEnvironmentId =
    useSearch({ from: "/settings/providers", shouldThrow: false })?.environmentId ?? null;
  useMateHeld(door.shell === "bare" ? null : (draftEnvironmentId ?? linkedEnvironmentId));
  // A draft is its environment's conversation too, and C1b suppresses it with the thread's.
  const conversation = useRouteConversation(door.shell === "bare" ? null : openMate.environmentId);
  const waited = selectRouteGate(gateInputs.target);
  // A conversation known by its row — its Mate's, or HQ's before the Mate has answered.
  const conversationKnown =
    useShownThreadShell(
      door.shell !== "bare" && openMate.draftId === null ? openMate.threadRef : null,
    ) !== null;
  // The link's one voice (`mateVoice`): the banner over a mounted conversation, the stage where
  // none can show yet; the Mate by its own name, never its container's host.
  const speakingMate = useZeropsMate(openMate.environmentId ?? NO_ENVIRONMENT);
  const speakingMateName = speakingMate.kind === "mate" ? speakingMate.mate.name : undefined;
  // A draft's route names no environment; its voice is its environment's all the same.
  const draftReachability = useEnvironmentReachability(draftEnvironmentId);
  const linkReachability =
    routeEnvironmentId === null
      ? draftReachability
      : waited.kind === "outlet"
        ? (waited.banner ?? READY)
        : waited.kind === "wait" || waited.kind === "unavailable"
          ? waited.reachability
          : null;
  const { recovery, seenGoing } = gateInputs;
  const nowMs = useSecondsNowMs(reachabilityCountsDown(linkReachability));
  const projectUnavailable = mateProjectUnavailable(recovery.standing);
  const speakingProjectId =
    openMate.environmentId === null ? undefined : (openMate.projectId ?? undefined);
  const speakingName =
    speakingMateName ?? ("name" in seenGoing ? seenGoing.name : undefined) ?? "The Mate";
  const waitsOnName = useDeletionWaitsOnName(
    seenGoing.kind === "waiting" ? seenGoing.continueBy : undefined,
  );
  const deletion = deletionNotice(seenGoing, speakingName, waitsOnName);
  // A deletion seen here outranks what its reads fail with on the way: a refused read of its
  // services is no trouble of the person's access.
  const recoveryPhrase =
    deletion ?? recoveryNotice(recovery, speakingMateName ?? gateInputs.mateName);
  const lastKnown = useLastKnownMateWords(speakingProjectId, speakingName);
  // Whether the viewer may operate the speaking Mate's project; unread claims nothing.
  const speakingCapabilities = useProjectCapabilities(speakingProjectId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const offlineSince = useMateOfflineSince(
    gateInputs.projectId,
    gateInputs.serviceId === undefined
      ? undefined
      : `${gateInputs.projectId}:${gateInputs.serviceId}`,
  );
  const speaksFor = openMate.environmentId;
  const hqKey = useAtomValue(serverEnvironment.hqKeyValueAtom(speaksFor));
  const conversationShown = waited.kind === "outlet" && conversation.kind === "shown";
  const knownAhead = waited.kind === "wait" && conversationKnown;
  // One stretch however the lost link alternates between reconnecting and retrying, and only
  // while the tab is shown: a link lost while the person was away is not slow when they return,
  // it starts being waited for then.
  const tabShown = useTabShown();
  const linkLost =
    conversationShown &&
    tabShown &&
    (linkReachability?.kind === "reconnecting" || linkReachability?.kind === "retrying");
  // A link not up yet is as quiet as a lost one: a Mate opened after a while away whose first probe
  // goes unanswered, or whose HQ link is not held yet, paints no notice it takes back a moment later.
  const settling =
    linkReachability !== null && linkReachability !== undefined && settlesQuietly(linkReachability);
  const linkSettling = linkLost || ((conversationShown || knownAhead) && tabShown && settling);
  const linkHeld = useHeldFor(linkSettling, MATE_VOICE_QUIET_MS);
  // Of a shown conversation only: an address that stops answering settles as a lost link does.
  const linkSlow = useHeldFor(conversationShown && linkSettling, MATE_VOICE_SLOW_MS);
  const voice =
    speaksFor !== null &&
    (waited.kind === "outlet" ||
      waited.kind === "wait" ||
      (waited.kind === "unavailable" && waited.reachability !== null))
      ? mateNoticeVoice({
          reachability: linkReachability,
          recovery,
          lastKnown,
          offlineSince,
          timestampFormat,
          conversationShown,
          linkHeld,
          linkSlow,
          hqKey,
          deletion,
          nowMs,
          mateName: speakingName,
          operates: speakingCapabilities.projectAccessKnown
            ? speakingCapabilities.operate
            : undefined,
        })
      : SILENT_VOICE;
  // A known conversation is drawn while its Mate is only on its way, its composer sending nothing
  // until the Mate is ready; a Mate with words of its own (stopped, restarting, not answering)
  // keeps its stage.
  const gate: typeof waited =
    knownAhead &&
    waited.kind === "wait" &&
    waited.reachability !== null &&
    (voice.surface === "none" ||
      (voice.surface === "stage" && stageOpens(voice)) ||
      (waited.reachability.kind !== "container" && settling && !linkHeld))
      ? { kind: "outlet", banner: waited.reachability, composer: "disabled" }
      : waited;
  const gatePhrase =
    recoveryPhrase ?? routeGatePhrase(gate, { nowMs, mateName: gateInputs.mateName });
  // The conversation the route names, for the stand-in its stage draws.
  const routeThreadRef = openMate.draftId === null ? openMate.threadRef : null;
  const handOverId = useLocation({ select: (location) => location.state.mateHandOver });
  useMateHandOverDestination(routeThreadRef, handOverId);
  useEffect(() => {
    mateDiagnostics.record({
      kind: "route-gate",
      verdict: gate.kind,
      environmentId: routeEnvironmentId,
    });
  }, [gate.kind, routeEnvironmentId]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      syncBrowserChromeTheme();
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  if (door.shell === "bare") {
    return (
      <>
        <DocumentTitleSync />
        <Outlet />
      </>
    );
  }
  // Nothing in the app can be done before an organization is chosen: the choice stands alone.
  if (organizationStatus === "needs-selection") {
    return (
      <>
        <DocumentTitleSync />
        <ZeropsOrganizationChoicePage />
      </>
    );
  }

  const appShell = (
    <AgentAdmissionComposition>
      <ZeropsReviewProvider>
        <CommandPalette>
          <AppSidebarLayout
            status={
              <>
                <RecoveryOutcomeStatus />
                <BrowserStatus inSettings={pathname === "/settings/browsers"} />
                <BirthDeletionOutcomes />
              </>
            }
          >
            <ConversationOpeningProvider>
              <RouteGateView
                gate={gate}
                phrase={gatePhrase}
                environmentId={routeEnvironmentId}
                projectId={projectUnavailable ? null : gateInputs.projectId}
                recoveryPhrase={recoveryPhrase}
                projectUnavailable={projectUnavailable}
                conversation={
                  projectUnavailable
                    ? { kind: "suppressed", reason: "access-denied" }
                    : conversation
                }
                voice={voice}
                stage={
                  gate.kind === "wait" ||
                  (gate.kind === "unavailable" && gate.reachability !== null) ? (
                    <LazyLinkStage
                      readPending={!gateInputs.conversationHeld}
                      threadRef={routeThreadRef ?? undefined}
                      composer={
                        routeThreadRef === null ? null : <RouteStandIn threadRef={routeThreadRef} />
                      }
                      environmentId={routeEnvironmentId}
                      projectId={gateInputs.projectId}
                      voice={voice.surface === "none" ? SILENT_STAGE : voice}
                    />
                  ) : null
                }
              >
                <Outlet />
              </RouteGateView>
            </ConversationOpeningProvider>
          </AppSidebarLayout>
          {/* The New Mate dialog over whatever is on screen — every "Add a Mate" asks here — and a
            new Mate's hand-over to its conversation; every "New project", taken to its page; a place's addresses, wherever a door opens them; a
            project's Delete; Put live, its sheet and its runs. */}
          <ZeropsNewMateHost />
          <ZeropsNewProjectCleanup />
          <ChiefSetupHost />
          <PlaceSheetHost />
          <PipelineDialogHost />
          {/* An address opened where no conversation has a side panel for it. */}
          <BrowserOverAppHost />
        </CommandPalette>
      </ZeropsReviewProvider>
    </AgentAdmissionComposition>
  );

  return (
    <ToastProvider>
      <AnchoredToastProvider>
        <DocumentTitleSync />
        <ContrastAppearanceSync />
        <GlassAppearanceSync />
        <FontAppearanceSync />
        {primaryEnvironmentAuthenticated ? <AuthenticatedTracingBootstrap /> : null}
        <ThreadNotificationCoordinator />
        <ConfirmDialogHost />
        <DoomHost />
        <CallSightNotice />
        <HostedStaticEnvironmentBootstrap />
        {primaryEnvironmentAuthenticated ? <EventRouter /> : null}
        {primaryEnvironmentAuthenticated ? <ProviderUpdatePrimaryNotification /> : null}
        {appShell}
      </AnchoredToastProvider>
    </ToastProvider>
  );
}

function ContrastAppearanceSync() {
  const appearanceContrast = useClientSettings((settings) => settings.appearanceContrast);
  const diffColorScheme = useClientSettings((settings) => settings.diffColorScheme);

  useEffect(() => {
    document.documentElement.dataset.diffColorScheme = diffColorScheme;
  }, [diffColorScheme]);

  useEffect(() => {
    applyAppearanceContrast(document.documentElement, appearanceContrast);
  }, [appearanceContrast]);

  return null;
}

function GlassAppearanceSync() {
  const glassOpacity = useClientSettings((settings) => settings.glassOpacity);

  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty("--glass-opacity", `${glassOpacity}%`);
    // Opaque glass shows nothing of what is behind it: no backdrop pass at all.
    if (glassOpacity === 100) {
      style.setProperty("--glass-backdrop", "none");
    } else {
      style.removeProperty("--glass-backdrop");
    }
  }, [glassOpacity]);

  return null;
}

function FontAppearanceSync() {
  const fontFamilySans = useClientSettings((settings) => settings.fontFamilySans);
  const fontFamilyCode = useClientSettings((settings) => settings.fontFamilyCode);
  const fontFamilyComposer = useClientSettings((settings) => settings.fontFamilyComposer);
  const fontSizeInterface = useClientSettings((settings) => settings.fontSizeInterface);
  const fontSizePrompt = useClientSettings((settings) => settings.fontSizePrompt);
  const fontSizeCode = useClientSettings((settings) => settings.fontSizeCode);
  const fontSmoothing = useClientSettings((settings) => settings.fontSmoothing);

  useEffect(() => {
    applyAppearanceFontVariables(document.documentElement, {
      sans: fontFamilySans,
      code: fontFamilyCode,
      composer: fontFamilyComposer,
      sizeInterface: fontSizeInterface,
      sizePrompt: fontSizePrompt,
      sizeCode: fontSizeCode,
      smoothing: fontSmoothing,
    });
  }, [
    fontFamilyCode,
    fontFamilyComposer,
    fontFamilySans,
    fontSizeCode,
    fontSizeInterface,
    fontSizePrompt,
    fontSmoothing,
  ]);

  return null;
}

function DocumentTitleSync() {
  const primaryServerVersion =
    useAtomValue(primaryServerConfigAtom)?.environment.serverVersion ?? null;
  const title = resolveServerBackedAppDisplayName({
    baseName: APP_BASE_NAME,
    fallbackDisplayName: APP_DISPLAY_NAME,
    fallbackStageLabel: APP_STAGE_LABEL,
    primaryServerVersion,
  });

  useEffect(() => {
    document.title = title;
  }, [title]);

  return null;
}

function HostedStaticEnvironmentBootstrap() {
  const { environments } = useEnvironments();
  const activeEnvironmentId = useActiveEnvironmentId();

  useEffect(() => {
    if (
      environments.some(
        (environment) => environment.entry.target._tag === "PrimaryConnectionTarget",
      )
    ) {
      return;
    }

    if (activeEnvironmentId) {
      return;
    }

    const firstSavedEnvironment = environments[0];
    if (!firstSavedEnvironment) {
      return;
    }

    setActiveEnvironmentId(firstSavedEnvironment.environmentId);
  }, [activeEnvironmentId, environments]);

  return null;
}

function RootRouteErrorView({ error }: ErrorComponentProps) {
  const router = useRouter();
  // A lazy surface whose code a deploy replaced reloads to the new build instead.
  const [reloading] = useState(() => staleChunkRecovery.recover(error));
  if (reloading) return <Loading className="fixed inset-0" label="The page" shape="area" />;
  const message = errorMessage(error);
  const details = errorDetails(error);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <Failure
        size="page"
        cause="Something went wrong."
        details={details}
        action={
          <>
            <Button onClick={() => void router.invalidate()}>Try again</Button>
            <Button variant="ghost" onClick={() => window.location.reload()}>
              Reload app
            </Button>
          </>
        }
      >
        {message}
      </Failure>
    </div>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }

  return "An unexpected router error occurred.";
}

function errorDetails(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  try {
    return JSON.stringify(error, null, 2);
  } catch {
    return "No additional error details are available.";
  }
}

function AuthenticatedTracingBootstrap() {
  useEffect(() => {
    void configureClientTracing();
  }, []);

  return null;
}

function EventRouter() {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const primaryEnvironment = usePrimaryEnvironment();
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, {
    reportFailure: false,
  });
  const serverConfig = useAtomValue(primaryServerConfigAtom);
  const serverConfigEvent = useAtomValue(primaryServerConfigEventAtom);
  const serverWelcome = useAtomValue(primaryServerWelcomeAtom);
  const readPathname = useEffectEvent(() => pathname);
  const handledBootstrapThreadIdRef = useRef<string | null>(null);
  const handledConfigEventRef = useRef(serverConfigEvent);
  const [keybindingsToastController] = useState<KeybindingsUpdateToastController>(() =>
    createKeybindingsUpdateToastController({}),
  );

  const handleWelcome = useEffectEvent((payload: ServerLifecycleWelcomePayload | null) => {
    if (!payload) return;

    setActiveEnvironmentId(payload.environment.environmentId);
    void (async () => {
      if (!payload.bootstrapProjectId || !payload.bootstrapThreadId) {
        return;
      }
      if (readPathname() !== "/") {
        return;
      }
      if (handledBootstrapThreadIdRef.current === payload.bootstrapThreadId) {
        return;
      }
      await navigate({
        to: "/$environmentId/$threadId",
        params: {
          environmentId: payload.environment.environmentId,
          threadId: payload.bootstrapThreadId,
        },
        replace: true,
      });
      handledBootstrapThreadIdRef.current = payload.bootstrapThreadId;
    })().catch(() => undefined);
  });

  const handleServerConfigUpdated = useEffectEvent(() => {
    const decision = keybindingsToastController.handle(serverConfigEvent);
    if (!decision) {
      return;
    }

    if (decision._tag === "Success") {
      noticeDoor.add({
        type: "success",
        title: "Keybindings updated",
        description: "Keybindings configuration reloaded successfully.",
      });
      return;
    }

    noticeDoor.add(
      noticeDoor.stacked({
        type: "warning",
        title: "Invalid keybindings configuration",
        description: decision.message,
        actionVariant: "secondary",
        actionProps: {
          children: "Open keybindings.json",
          onClick: () => {
            if (!serverConfig || !primaryEnvironment) {
              return;
            }

            const editor = resolveAndPersistPreferredEditor(serverConfig.availableEditors);
            if (!editor) {
              return;
            }
            void (async () => {
              const result = await openInEditor({
                environmentId: primaryEnvironment.environmentId,
                input: {
                  cwd: serverConfig.keybindingsConfigPath,
                  editor,
                },
              });
              if (result._tag === "Success") {
                return;
              }
              const error = squashAtomCommandFailure(result);
              noticeDoor.add(
                noticeDoor.stacked({
                  type: "error",
                  title: "Unable to open keybindings file",
                  description: failureWords(error, "Unknown error opening file."),
                }),
              );
            })();
          },
        },
      }),
    );
  });

  useEffect(() => {
    if (!serverConfig) {
      return;
    }

    setActiveEnvironmentId(serverConfig.environment.environmentId);
  }, [serverConfig]);

  useEffect(() => {
    handleWelcome(serverWelcome);
  }, [serverWelcome]);

  useEffect(() => {
    if (serverConfigEvent === null || handledConfigEventRef.current === serverConfigEvent) {
      return;
    }
    handledConfigEventRef.current = serverConfigEvent;
    handleServerConfigUpdated();
  }, [serverConfigEvent]);

  return null;
}

function BrowserStatus({ inSettings }: { readonly inSettings: boolean }) {
  const reader = useNewBrowsers();
  const [closed, close] = closedBrowserCode.useValue();
  const { signOut } = useZeropsSession();
  const hq = useOfficialHq();
  const mates = useZeropsMateDirectory();
  return (
    <BrowserNotices
      reader={reader}
      inSettings={inSettings}
      closed={closed}
      close={close}
      windowOnly={browserKeyKind() === "window"}
      signOut={signOut}
      thisBrowser={hq?.api.thisBrowser}
      mates={Array.from(mates.values()).flatMap((mate) => (mate ? [mate.name] : []))}
    />
  );
}
