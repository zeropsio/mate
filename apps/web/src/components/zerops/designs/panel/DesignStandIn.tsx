/**
 * A design's tab while the route stands its Mate's stage (the gate waits: the Mate is stopped,
 * starting, updating, unreachable, or this visit never reached it): the same Design tab, its
 * designs as the project saved them, to look at. The stage beside it says the Mate's state with
 * its press; where the tab takes the whole row, the tab says them once (`away`).
 */
import { useMemo, useRef } from "react";

import type { StandInAway } from "../../../chat/ConversationPanelStandIn";
import { usePanelAlone } from "../../../RightPanelShell";
import type { DesignApp } from "../app/DesignApp";
import { DesignPanel, type DesignPanelProps } from "./DesignPanel";

const nothing = () => undefined;
const NO_DRAWERS: DesignPanelProps["drawers"] = [];
const NO_MODELS: DesignPanelProps["driverModels"] = [];
/** No app runs beside it: its Mate is away. */
const NO_APP: Pick<DesignApp, "addresses" | "from" | "groupId"> = {
  addresses: [],
  from: { kind: "application" },
  groupId: undefined,
};

export function DesignStandIn(props: {
  /** The route's conversation, whose panel was left open on its Design tab. */
  readonly threadRef: DesignPanelProps["threadRef"];
  readonly path: string | null;
  readonly mate: string | undefined;
  readonly away: StandInAway | null;
}) {
  // Nothing composes beside it: the conversation is not here, so nothing is asked of it.
  const composer = useRef(null);
  const alone = usePanelAlone();
  const away = useMemo(
    () =>
      alone && props.away !== null
        ? { words: props.away.words, press: null, control: props.away.line }
        : null,
    [alone, props.away],
  );
  return (
    <DesignPanel
      app={NO_APP}
      codeFolder={null}
      composer={composer}
      drawers={NO_DRAWERS}
      driver={null}
      driverModels={NO_MODELS}
      mate={props.mate}
      mateAway={away}
      onAsks={nothing}
      onDrawWith={nothing}
      onSendAsk={nothing}
      onSignInDrawer={nothing}
      path={props.path}
      severalAgents={false}
      threadRef={props.threadRef}
      working={false}
      writable={false}
    />
  );
}
