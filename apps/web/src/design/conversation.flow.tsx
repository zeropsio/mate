import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { refusedChangeConversation, watchedConversation } from "./conversation.fixtures";
import states from "./conversation.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ConversationTranscript,
  frame: "page",
  states: {
    "change-refused": refusedChangeConversation,
    watcher: {
      kind: "route",
      props: watchedConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
  },
});
