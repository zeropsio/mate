import { type AgentCardKind, agentCard } from "@t3tools/shared/agentCards";
import { type ComponentProps, useMemo } from "react";

import { CrewAskFence } from "./CrewAsk";
import { CrewRunAskFence } from "./CrewRunAsk";
import { PictureAskFence } from "./PictureAsk";
import { ScheduleAskFence } from "./ScheduleAsk";

/**
 * A fence that holds one of the Mate's cards (`agentCards`), drawn as that card once the Mate
 * finished it: half-written JSON is nothing to read. JSON that is no card draws nothing, never its
 * code: the Mate is told why and draws it again (`decide.cards.ts`).
 */
export function AgentCardFence({
  kind,
  code,
  threadRef,
}: {
  readonly kind: AgentCardKind;
  readonly code: string;
  readonly threadRef: ComponentProps<typeof CrewAskFence>["threadRef"];
}) {
  const card = useMemo(() => cardOf(kind, code), [code, kind]);
  if (card === null) return null;
  switch (card.kind) {
    case "crew-ask":
      return <CrewAskFence ask={card.ask} threadRef={threadRef} />;
    case "crew-run":
      return <CrewRunAskFence ask={card.ask} threadRef={threadRef} />;
    case "schedule-ask":
      return <ScheduleAskFence ask={card.ask} threadRef={threadRef} />;
    case "picture-ask":
      return <PictureAskFence ask={card.ask} threadRef={threadRef} />;
  }
}

/** The card with its kind beside it, so each kind's component takes its own. */
function cardOf(kind: AgentCardKind, code: string) {
  const read = <Kind extends AgentCardKind>(of: Kind) => {
    const ask = agentCard(of, code);
    return ask === null ? null : { kind: of, ask };
  };
  switch (kind) {
    case "crew-ask":
      return read("crew-ask");
    case "crew-run":
      return read("crew-run");
    case "schedule-ask":
      return read("schedule-ask");
    case "picture-ask":
      return read("picture-ask");
  }
}
