/**
 * The conversation's side panel, standing in while the conversation is on its way
 * (`conversationPanelStandIn`): the same frame at the same width, its head and its layout controls
 * in their places and inert, its page waiting with the one look the panel waits with (`Loading`,
 * its room held), so nothing moves when the conversation takes over.
 */
import type { MateReach } from "@t3tools/shared/mateReach";
import type { ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { shownPlace, useRightPanelStore, type ThreadRightPanelState } from "~/rightPanelStore";

import { SidePanelFrame } from "../sidePanel/SidePanelFrame";
import { sidePanelPlaces } from "../sidePanel/sidePanel.logic";
import { SubjectMenu } from "../sidePanel/SubjectMenu";
import { Loading } from "../ui/loading";
import { panelDraws, panelLaunches } from "../zerops/panelDoors.logic";
import { conversationPanelStandIn } from "./conversationPanelStandIn.logic";
import { PanelLayoutControls, RightPanelMaximizeControl } from "./PanelLayoutControls";

const CLOSED: ThreadRightPanelState = { isOpen: false };
const NO_VERSIONS = { subjects: [], production: undefined };
const nothing = () => undefined;

/** The thread's panel standing in beside its opening, or null where the opening is full width. */
export function useConversationPanelStandIn(
  threadKey: string | undefined,
  chief: boolean,
  reach: MateReach,
): ReactNode {
  const stored = useRightPanelStore((state) =>
    threadKey === undefined ? CLOSED : (state.byThreadKey[threadKey] ?? CLOSED),
  );
  const sheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const standIn = conversationPanelStandIn({ panel: stored, sheet, chief });
  if (!panelLaunches(reach) || standIn === null || threadKey === undefined) return null;
  const places = sidePanelPlaces(chief);
  const place = shownPlace(stored, places);
  return (
    <>
      <div
        className="absolute top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1 [-webkit-app-region:no-drag]"
        data-workspace-titlebar-controls
        inert
      >
        <RightPanelMaximizeControl maximized={false} onToggle={nothing} />
        <PanelLayoutControls
          liveAgentCount={0}
          onToggleRightPanel={nothing}
          onToggleTerminal={nothing}
          rightPanelAvailable
          rightPanelOpen
          rightPanelShortcutLabel={null}
          terminalAvailable={panelDraws({ kind: "terminal" }, reach)}
          terminalOpen={false}
          terminalShortcutLabel={null}
        />
      </div>
      <SidePanelFrame
        defaultWidth={standIn.defaultWidth}
        head={{
          kind: "places",
          subject: chief ? null : (
            <SubjectMenu
              groupId={undefined}
              onChoose={nothing}
              subject={null}
              versions={NO_VERSIONS}
            />
          ),
          place,
          onPlace: nothing,
        }}
        inert
        mode="inline"
        pageKey={place}
        widthStorageKey={`t3code:preview-panel-width:${threadKey}`}
      >
        <Loading label="The panel" shape="room" />
      </SidePanelFrame>
    </>
  );
}
