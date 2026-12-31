import type { ComponentProps } from "react";

import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { CrewTimelineContext } from "~/components/zerops/crew/CrewTaskCard";
import { crewTold, crewToldCrew } from "./crew-told.fixtures";
import states from "./crew-told.states";
import { defineFlow, withRunCards } from "./mount";

/** A crewmate's conversation, its crew given as the chat gives it. */
const CrewmateTimeline = (props: ComponentProps<typeof MessagesTimeline>) => (
  <CrewTimelineContext value={crewToldCrew}>
    <MessagesTimeline {...props} />
  </CrewTimelineContext>
);

export default defineFlow(states, {
  view: withRunCards(CrewmateTimeline, (props) => props),
  frame: "page",
  states: {
    "T-landed-working": crewTold({ live: true, tells: "landed" }),
    "T-landed-ended": crewTold({ live: false, tells: "landed" }),
    "T-said-working": crewTold({ live: true, tells: "said" }),
    "T-many-working": crewTold({ live: true, tells: "many" }),
    "T-unnamed-working": crewTold({ live: true, tells: "unnamed" }),
    "T-mate-answers": crewTold({ live: true, tells: "mateAnswers" }),
    "T-person-answers": crewTold({ live: true, tells: "personAnswers" }),
  },
});
