/**
 * The conversation's right panel, standing in while the conversation is on its way
 * (`conversationPanelStandIn`): the same panel at the same width, its tabs and its layout controls
 * in their places and inert, its surface waiting with the one look the conversation's panel waits
 * with (`Loading`, its room held), so nothing moves when the conversation takes over.
 */
import type { MateReach } from "@t3tools/shared/mateReach";
import { Suspense, useEffect, type ComponentProps, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { RIGHT_PANEL_KINDS, type RightPanelAvailability } from "~/rightPanelKinds";
import {
  maximizedPanelPreference,
  useRightPanelStore,
  type ThreadRightPanelState,
} from "~/rightPanelStore";

import { DesignHold } from "~/zerops/designs/DesignHold";
import { MateNotHere } from "~/zerops/designs/useMateAway";

import { LazyDesignPanel, LazyDesignStandIn } from "../ConversationLazyPanels";
import { RightPanelTabs } from "../RightPanelTabs";
import { Loading } from "../ui/loading";
import { conversationPanel, panelDraws } from "../zerops/panelDoors.logic";
import { conversationPanelStandIn } from "./conversationPanelStandIn.logic";
import { PanelLayoutControls, RightPanelMaximizeControl } from "./PanelLayoutControls";

const CLOSED: ThreadRightPanelState = { isOpen: false, activeSurfaceId: null, surfaces: [] };
const NO_IDS: ReadonlySet<string> = new Set();
const NO_LABELS: ReadonlyMap<string, string> = new Map();
const NONE_OFFERED = Object.fromEntries(
  RIGHT_PANEL_KINDS.map((kind) => [kind, "hidden" satisfies RightPanelAvailability]),
) as Record<(typeof RIGHT_PANEL_KINDS)[number], RightPanelAvailability>;
const nothing = () => undefined;

/** What the stage says of its Mate away, for a design's tab that takes the whole row. */
export interface StandInAway {
  readonly words: string;
  /** The stage's own press (`MateLinkLine`). */
  readonly line: ReactNode;
}

/**
 * The thread's panel standing in beside its opening (`panel`), or null where the opening is full
 * width; `takesRow` where the person gave the panel the whole row (its maximise press), as `ChatView`
 * draws it: the conversation's column never shows first beside it. A
 * design's tab is no stand-in: it draws the design as the project saved it (`DesignStandIn`) once the
 * Mate is away or long waited for, and
 * says the stage's words with its press only where it takes the whole row.
 */
export function useConversationPanelStandIn(
  threadKey: string | undefined,
  chief: boolean,
  reach: MateReach,
  /** The Mate by name, and what its stage says of it away. */
  designTab?: {
    readonly threadRef: ComponentProps<typeof LazyDesignStandIn>["threadRef"];
    readonly mate: string | undefined;
    readonly away: StandInAway | null;
    /** The stage says its Mate is away (`mateAwayBy`), not that it opens. */
    readonly mateAway: boolean;
  },
): { readonly panel: ReactNode; readonly takesRow: boolean } | null {
  const stored = useRightPanelStore((state) =>
    threadKey === undefined ? CLOSED : (state.byThreadKey[threadKey] ?? CLOSED),
  );
  const { panel, launcher, toggle } = conversationPanel(stored, reach);
  const sheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const [maximizedKey] = maximizedPanelPreference.useValue();
  const standIn = conversationPanelStandIn({ panel, sheet, chief });
  const shownDesign =
    standIn?.surfaces.find((surface) => surface.id === standIn.activeSurfaceId)?.kind === "design";
  // The design's own panel comes next: its code is fetched now, while the conversation is on its
  // way, so its canvas follows the stand-in on its first commit.
  useEffect(() => {
    if (shownDesign) LazyDesignPanel.preload();
  }, [shownDesign]);
  if (standIn === null || threadKey === undefined) return null;
  const takesRow = maximizedKey === threadKey;
  // A design opens wide, the conversation at its own width beside it, as `ChatView` draws it: the
  // page splits there from its first frame, never first at the panel's width (3.22).
  const active = standIn.surfaces.find((surface) => surface.id === standIn.activeSurfaceId);
  const design = active?.kind === "design";
  return {
    takesRow,
    panel: (
      <>
        {chief ? (
          <div
            className="absolute top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1 [-webkit-app-region:no-drag]"
            data-workspace-titlebar-controls
            inert
          >
            <RightPanelMaximizeControl maximized={takesRow} onToggle={nothing} />
            <PanelLayoutControls
              liveAgentCount={0}
              onToggleRightPanel={nothing}
              onToggleTerminal={nothing}
              rightPanelAvailable={toggle}
              rightPanelOpen
              rightPanelShortcutLabel={null}
              terminalAvailable={panelDraws({ kind: "terminal" }, reach)}
              terminalOpen={false}
              terminalShortcutLabel={null}
            />
          </div>
        ) : null}
        <RightPanelTabs
          inert
          mode="inline"
          launcher={launcher}
          // Under an app bar the panel's corner holds its full screen alone, as `ChatView` draws it.
          layoutControls={
            chief ? null : <RightPanelMaximizeControl maximized={takesRow} onToggle={nothing} />
          }
          maximized={takesRow}
          widthStorageKey={`t3code:preview-panel-width:${threadKey}`}
          wide={design}
          liveSurface={design && designTab !== undefined}
          aloneWhereNarrow
          {...(standIn.defaultWidth === undefined ? {} : { defaultWidth: standIn.defaultWidth })}
          surfaces={standIn.surfaces}
          activeSurfaceId={standIn.activeSurfaceId}
          pendingSurfaceIds={NO_IDS}
          terminalLabelsById={NO_LABELS}
          onActivate={nothing}
          onCloseSurface={nothing}
          onCloseOtherSurfaces={nothing}
          onCloseSurfacesToRight={nothing}
          onCloseAllSurfaces={nothing}
          onCopyFilePath={nothing}
          availability={NONE_OFFERED}
          onAdd={nothing}
          onAddTerminal={nothing}
          liveAgentCount={0}
        >
          {design && designTab !== undefined ? (
            <MateNotHere value={designTab.mateAway}>
              {/* Asked with the conversation, before the canvas's code (`DesignHold`). */}
              {active !== undefined && "path" in active ? (
                <DesignHold environmentId={designTab.threadRef.environmentId} path={active.path} />
              ) : null}
              {/* Its canvas comes in its own time: the stage beside it never waits for it. */}
              <Suspense fallback={<Loading label="The panel" shape="room" />}>
                <LazyDesignStandIn
                  away={designTab.away}
                  mate={designTab.mate}
                  path={active !== undefined && "path" in active ? active.path : null}
                  threadRef={designTab.threadRef}
                />
              </Suspense>
            </MateNotHere>
          ) : (
            <Loading label="The panel" shape="room" />
          )}
        </RightPanelTabs>
      </>
    ),
  };
}
