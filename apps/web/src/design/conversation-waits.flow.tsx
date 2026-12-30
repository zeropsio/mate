import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { waitsStates } from "./conversation-waits.fixtures";
import states from "./conversation-waits.states";
import { defineFlow, withRunCards } from "./mount";

export default defineFlow(states, {
  view: withRunCards(ConversationTranscript, (props) => props.timeline.timeline),
  frame: "page",
  states: waitsStates,
});
