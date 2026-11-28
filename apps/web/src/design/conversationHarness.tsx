/**
 * Real moments of Mates' conversations in the real conversation list: each moment's engine
 * records (`conversationMoments.ts`) projected as the app projects a held conversation
 * (`engineThread`, its run cards from the same records) and drawn by `KeptTimelines` under the
 * conversation's top bar, beside a composer's stand-in, at the owner's 1786 × 1000 beside the
 * 435 px menu. `?moment=<id>` picks the moment (`?theme=dark`).
 *
 * Fixtures only. Nothing here ships.
 */
import { RegistryContext } from "@effect/atom-react";
import { mateEngineHostAtom, mateImageDimensions } from "@t3tools/client-runtime/data";
import { engineHostOfRecords, engineThreadOfRecords } from "@t3tools/client-runtime/data/fixtures";
import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import type { AccountScope } from "@t3tools/client-runtime/zerops/data";
import { EnvironmentId, TurnId } from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import type { LegendListRef } from "@legendapp/list/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { Atom, AtomRegistry } from "effect/reactivity";
import { StrictMode, useMemo, useRef, type ContextType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { MateImagesContext } from "~/assets/MateImages";
import { Button } from "~/components/ui/button";
import { deriveDock } from "~/components/chat/conversationDock.logic";
import { KeptTimelines } from "~/components/chat/KeptTimelines";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import {
  createMessageAttachmentPreviewProjector,
  deriveTimelineEntries,
  deriveTurnPlans,
  deriveWorkLogEntries,
} from "~/session-logic";
import { deriveZeropsThreadModel } from "~/state/zerops";
import { InventoryContext, type Inventory } from "~/zerops/inventoryContext";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import { ZeropsDataContext, type ZeropsDataContextValue } from "~/zerops/zeropsDataContext";
import "../index.css";
import { CONVERSATION_MOMENTS, type ConversationMoment } from "./conversationMoments";
import { harnessAppearance, harnessFramed } from "./harnessPage";

const params = new URLSearchParams(location.search);
const ENVIRONMENT = EnvironmentId.make("environment-conversation");
const COMPOSER_HEIGHT = 132;
const noop = () => {};
const keptForever = () => true;
const readsNothing = () => null;

/** A pasted screenshot's stand-in: a light page with a header and two cards, numbered. */
function pictureUrl(id: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">` +
    `<rect width="1280" height="800" fill="#f4f4f5"/><rect width="1280" height="72" fill="#27272a"/>` +
    `<rect x="80" y="140" width="520" height="300" rx="20" fill="#ffffff" stroke="#d4d4d8"/>` +
    `<rect x="680" y="140" width="520" height="300" rx="20" fill="#ffffff" stroke="#d4d4d8"/>` +
    `<rect x="80" y="500" width="1120" height="200" rx="20" fill="#e4e4e7"/>` +
    `<text x="110" y="200" font-family="system-ui" font-size="40" fill="#52525b">${id}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * A stand-in for the account's pictures (`MateImagesContext`): every picture a Mate's words show
 * by its workspace path reads as a light screenshot named after its file, 1280 × 800, at once.
 */
function standInPictures() {
  const svg = (label: string) =>
    new Blob(
      [
        `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">` +
          `<rect width="1280" height="800" fill="#eef0f3"/><rect width="1280" height="64" fill="#1f2937"/>` +
          `<rect x="440" y="180" width="400" height="440" rx="24" fill="#ffffff" stroke="#cbd5e1"/>` +
          `<rect x="480" y="240" width="320" height="40" rx="8" fill="#e2e8f0"/>` +
          `<rect x="480" y="300" width="320" height="40" rx="8" fill="#e2e8f0"/>` +
          `<rect x="480" y="520" width="320" height="56" rx="12" fill="#2563eb"/>` +
          `<text x="40" y="760" font-family="system-ui" font-size="28" fill="#64748b">${label}</text></svg>`,
      ],
      { type: "image/svg+xml" },
    );
  const reads = new Map<string, Atom.Atom<unknown>>();
  const store = {
    data: {
      project: (projection: unknown, key: unknown) => {
        if (projection === mateImageDimensions) return Atom.make(new Map());
        const path =
          (key as { readonly resource?: { readonly path?: string } }).resource?.path ?? "picture";
        const known = reads.get(path);
        if (known !== undefined) return known;
        const read = Atom.make({
          kind: "ready",
          blob: svg(path.split("/").pop() ?? path),
          digest: path,
          dimensions: { width: 1280, height: 800 },
        });
        reads.set(path, read);
        return read;
      },
    },
  };
  const urls = new Map<string, string>();
  const presentations = {
    get: (_environment: unknown, blob: Blob, digest?: string) => {
      const key = digest ?? "picture";
      let url = urls.get(key);
      if (url === undefined) {
        url = URL.createObjectURL(blob);
        urls.set(key, url);
      }
      return {
        url,
        decoded: false,
        pixels: undefined,
        decode: () => Promise.resolve(),
        dispose: () => {},
      };
    },
  };
  return {
    store,
    images: { demand: () => () => {}, retry: () => {} },
    presentations,
  } as unknown as NonNullable<ContextType<typeof MateImagesContext>>;
}

const PICTURES = standInPictures();

function useMomentTimeline(moment: ConversationMoment) {
  return useMemo(() => {
    const key = { environmentId: ENVIRONMENT, conversationId: moment.conversationId };
    const thread = engineThreadOfRecords(key, moment.records);
    const host = engineHostOfRecords(key, moment.records);
    const activities = thread?.activities ?? [];
    const latest = thread?.latestTurn ?? null;
    const running = latest?.state === "running" ? latest.turnId : null;
    const zerops = deriveZeropsThreadModel({ activities, runningTurnId: running });
    const project = createMessageAttachmentPreviewProjector();
    const messages = (thread?.messages ?? []).map((message) =>
      project(message, (attachment) => pictureUrl(attachment.id)),
    );
    const entries = deriveTimelineEntries(
      messages,
      thread?.proposedPlans ?? [],
      deriveWorkLogEntries(activities, { exclude: zerops.zeropsActivityIds }),
      deriveTurnPlans(activities),
      zerops.entries,
    );
    const registry = AtomRegistry.make({
      initialValues: [
        [mateEngineHostAtom, host],
        [
          zeropsMatesAtom,
          new Map([
            [
              ENVIRONMENT,
              {
                name: moment.mate.name,
                tint: moment.mate.tint,
                shape: MATE_SHAPE_OF_TINT[moment.mate.tint],
                project: "Webdev",
                projectUrl: "https://app.zerops.io/project/harness",
                connected: true,
              },
            ],
          ]),
        ],
      ],
    });
    return {
      registry,
      entries,
      latestTurn:
        latest === null
          ? null
          : {
              turnId: TurnId.make(latest.turnId),
              state: latest.state,
              startedAt: latest.startedAt,
              completedAt: latest.completedAt,
            },
      running: running === null ? null : TurnId.make(running),
    };
  }, [moment]);
}

function Conversation({ moment }: { readonly moment: ConversationMoment }) {
  const { registry, entries, latestTurn, running } = useMomentTimeline(moment);
  const listRef = useRef<LegendListRef | null>(null);
  const working = running !== null;
  const dock = useMemo(
    () =>
      deriveDock({
        timelineEntries: entries,
        isWorking: working,
        runningTurnId: running,
        agentPanelModel: emptyAgentPanelModel(),
        plan: null,
        pause: null,
      }),
    [entries, running, working],
  );
  const routeThreadKey = `${ENVIRONMENT}:${moment.conversationId}`;
  return (
    <RegistryContext value={registry}>
      <MateImagesContext value={PICTURES}>
        <main className="flex min-w-0 flex-1 flex-col">
          <WorkspacePageHeader
            className="relative bg-toolbar font-medium text-body text-toolbar-foreground"
            data-chat-header
          >
            {moment.mate.name}
          </WorkspacePageHeader>
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="relative flex min-h-0 flex-1 flex-col">
              <KeptTimelines
                alive={keptForever}
                crewTimeline={null}
                open={routeThreadKey}
                Reader={readsNothing}
                timeline={{
                  isWorking: working,
                  activeTurnStartedAt: working ? (latestTurn?.startedAt ?? null) : null,
                  listRef,
                  timelineEntries: entries,
                  latestTurn,
                  runningTurnId: running,
                  working: dock,
                  routeThreadKey,
                  onImageExpand: noop,
                  activeThreadEnvironmentId: ENVIRONMENT,
                  markdownCwd: undefined,
                  resolvedTheme: harnessAppearance,
                  timestampFormat: "locale",
                  workspaceRoot: undefined,
                  anchorMessageId: null,
                  onAnchorReady: noop,
                  contentInsetEndAdjustment: COMPOSER_HEIGHT,
                  liveFollowEnabled: params.get("at") !== "top",
                  onIsAtEndChange: noop,
                  onPersonInput: noop,
                  onManualNavigation: noop,
                  hideEmptyPlaceholder: false,
                  loading: false,
                  syncing: false,
                  topFadeEnabled: true,
                  flowRead: true,
                }}
              />
            </div>
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pt-2"
              style={{ height: COMPOSER_HEIGHT }}
            >
              <div
                className="mx-auto max-w-3xl rounded-sheet border border-border bg-card shadow-sm"
                style={{ height: COMPOSER_HEIGHT - 20 }}
              />
            </div>
          </div>
        </main>
      </MateImagesContext>
    </RegistryContext>
  );
}

function Page() {
  const id = params.get("moment") ?? CONVERSATION_MOMENTS[0]!.id;
  const moment = CONVERSATION_MOMENTS.find((candidate) => candidate.id === id);
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {harnessFramed ? null : (
        <aside
          className="flex shrink-0 flex-col items-start gap-1 overflow-y-auto border-border border-r p-4"
          style={{ width: 435 }}
        >
          {CONVERSATION_MOMENTS.map((candidate) => (
            <Button
              key={candidate.id}
              aria-current={candidate.id === id ? "true" : undefined}
              onClick={() => {
                const next = new URLSearchParams(location.search);
                next.set("moment", candidate.id);
                location.search = next.toString();
              }}
              size="sm"
              variant={candidate.id === id ? "secondary" : "ghost"}
            >
              {candidate.label}
            </Button>
          ))}
        </aside>
      )}
      {moment === undefined ? null : <Conversation key={moment.id} moment={moment} />}
    </div>
  );
}

/** The signed-in viewer a task's card reads; nothing more of an account. */
const VIEWER = {
  user: { id: "user-ada" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

/** The markdown's commands ask the account's grant what they may do: stand-ins that answer nothing. */
function Standins({ children }: { readonly children: ReactNode }) {
  const inventory: Inventory = {
    projects: [],
    isLoading: false,
    error: null,
    projectRefs: new Map(),
    authority: new Map(),
    lost: new Set(),
    deleted: [],
  };
  const data: ZeropsDataContextValue = {
    scope: {} as AccountScope,
    signals: { hidden: () => false, online: () => true, listen: () => () => undefined },
    organizationRef: () => {
      throw new Error("not in the harness");
    },
    projectRef: () => {
      throw new Error("not in the harness");
    },
  };
  return (
    <ZeropsSessionContext.Provider value={VIEWER}>
      <ZeropsDataContext value={data}>
        <InventoryContext value={inventory}>{children}</InventoryContext>
      </ZeropsDataContext>
    </ZeropsSessionContext.Provider>
  );
}

// The task's and the Board's links need a router; nothing here navigates.
const router = createRouter({
  routeTree: createRootRoute({ component: Page }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Standins>
        <RouterProvider router={router} />
      </Standins>
    </StrictMode>,
  );
}
