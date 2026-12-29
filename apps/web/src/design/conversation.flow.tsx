import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import {
  limitedChangeConversation,
  openAskConversation,
  pictureAnswerConversation,
  remotePictureConversation,
  tryAnswerConversation,
  putAtItemConversation,
  settledAsksConversation,
  watchedAsksConversation,
  refusedChangeConversation,
  carriedChangeConversation,
  undeliveredConversation,
  unresolvedChangeConversation,
  watchedConversation,
} from "./conversation.fixtures";
import { Button } from "~/components/ui/button";
import { backgroundJobStates } from "./backgroundJobs.fixtures";
import { contextStates } from "./context.fixtures";
import { helperTrayStates } from "./helpersTray.fixtures";
import { refusedCallStates } from "./refusedCall.fixtures";
import states from "./conversation.states";
import { defineFlow, withRunCards } from "./mount";

export default defineFlow(states, {
  // The runs its entries tell, as the engine hands a Mate's conversation them.
  view: withRunCards(ConversationTranscript, (props) => props.timeline.timeline),
  frame: "page",
  states: {
    "answer-pictures": {
      kind: "route",
      props: pictureAnswerConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
    "answer-remote-picture": {
      kind: "route",
      props: remotePictureConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
    "answer-try": {
      kind: "route",
      props: tryAnswerConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
    "asks-open": openAskConversation,
    "asks-settled": settledAsksConversation,
    "asks-watched": watchedAsksConversation,
    "put-at-item": putAtItemConversation,
    ...contextStates,
    ...helperTrayStates,
    ...backgroundJobStates,
    ...refusedCallStates,
    "change-limit": limitedChangeConversation,
    "change-refused": refusedChangeConversation,
    "change-unresolved": unresolvedChangeConversation,
    "carried-draft": carriedChangeConversation,
    "not-delivered": {
      kind: "route",
      props: undeliveredConversation,
      route: { path: "/conversation", entry: "/conversation" },
    },
    "watcher-shared-name": {
      kind: "route",
      props: {
        ...watchedConversation,
        watcher: { ...watchedConversation.watcher!, ownerName: "Avery (avery@studio.example)" },
      },
      route: { path: "/conversation", entry: "/conversation" },
    },
    "watcher-stopped": {
      kind: "route",
      props: {
        ...watchedConversation,
        watcher: {
          ...watchedConversation.watcher!,
          banners: [
            {
              id: "mate-link",
              variant: "default",
              icon: null,
              title: "Bea is stopped.",
              description: "Start it to pick up where it left off.",
              actions: (
                <Button size="sm" variant="primary">
                  Start
                </Button>
              ),
            },
          ],
        },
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
