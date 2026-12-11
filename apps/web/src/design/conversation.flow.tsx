import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import {
  limitedChangeConversation,
  oneDraftCheckingConversation,
  oneDraftHeldConversation,
  oneDraftMergedConversation,
  oneDraftMergedUnreadConversation,
  openAskConversation,
  pictureAnswerConversation,
  settledAsksConversation,
  watchedAsksConversation,
  refusedChangeConversation,
  unresolvedChangeConversation,
  watchedConversation,
} from "./conversation.fixtures";
import { backgroundJobStates } from "./backgroundJobs.fixtures";
import { helperTrayStates } from "./helpersTray.fixtures";
import { refusedCallStates } from "./refusedCall.fixtures";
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
    ...helperTrayStates,
    ...backgroundJobStates,
    ...refusedCallStates,
    "change-limit": limitedChangeConversation,
    "change-refused": refusedChangeConversation,
    "change-unresolved": unresolvedChangeConversation,
    "one-draft-held": oneDraftHeldConversation,
    "one-draft-checking": oneDraftCheckingConversation,
    "one-draft-merged": oneDraftMergedConversation,
    "one-draft-merged-unread": oneDraftMergedUnreadConversation,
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
