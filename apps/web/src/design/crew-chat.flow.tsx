import type { ComponentProps } from "react";

import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { type CrewTimeline, CrewTimelineContext } from "~/components/zerops/crew/CrewTaskCard";
import { crewChat } from "./crew-chat.fixtures";
import states from "./crew-chat.states";
import { defineFlow, withRunCards } from "./mount";

/** An agent's conversation the crew writes into, its crew given as the chat gives it. */
const CrewChat = ({
  crew,
  ...props
}: ComponentProps<typeof MessagesTimeline> & { readonly crew: CrewTimeline | null }) => (
  <CrewTimelineContext value={crew}>
    <MessagesTimeline {...props} />
  </CrewTimelineContext>
);

export default defineFlow(states, {
  view: withRunCards(CrewChat, (props) => props),
  frame: "page",
  states: {
    builder: crewChat("builder"),
    building: crewChat("building"),
    notes: crewChat("notes"),
    "sent-back": crewChat("sent-back"),
    reviewer: crewChat("reviewer"),
    lead: crewChat("lead"),
    mate: crewChat("mate"),
    errands: crewChat("errands"),
    "no-lead": crewChat("no-lead"),
  },
});
