import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { watchedConversation } from "./conversation.fixtures";
import states from "./conversation.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ConversationTranscript,
  frame: "page",
  states: {
    watcher: {
      kind: "route",
      props: watchedConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
  },
});
