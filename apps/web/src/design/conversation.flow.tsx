import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import {
  limitedChangeConversation,
  openAskConversation,
  pictureAnswerConversation,
  settledAsksConversation,
  watchedAsksConversation,
  refusedChangeConversation,
  unresolvedChangeConversation,
  watchedConversation,
} from "./conversation.fixtures";
import { revealConversation } from "./ask-reveal.fixtures";
import { helperTrayStates } from "./helpersTray.fixtures";
import states from "./conversation.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ConversationTranscript,
  frame: "page",
  states: {
    "answer-pictures": {
      kind: "route",
      props: pictureAnswerConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
    "asks-open": openAskConversation,
    "asks-settled": settledAsksConversation,
    "asks-watched": watchedAsksConversation,
    "reveal-far": revealConversation(3, 60),
    "reveal-near": revealConversation(3, 5),
    ...helperTrayStates,
    "change-limit": limitedChangeConversation,
    "change-refused": refusedChangeConversation,
    "change-unresolved": unresolvedChangeConversation,
    "watcher-shared-name": {
      kind: "route",
      props: {
        ...watchedConversation,
        watcher: { ...watchedConversation.watcher!, ownerName: "Avery (avery@studio.example)" },
      },
      route: { path: "/conversation", entry: "/conversation" },
    },
    watcher: {
      kind: "route",
      props: watchedConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
  },
});
