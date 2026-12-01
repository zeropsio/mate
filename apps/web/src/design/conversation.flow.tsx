import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { ZeropsNextStepStrip } from "~/components/zerops/ZeropsNextStepBanner";
import {
  composerStandingStates,
  standingFixture,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  limitedChangeConversation,
  openAskConversation,
  settledAsksConversation,
  watchedAsksConversation,
  refusedChangeConversation,
  unresolvedChangeConversation,
  watchedConversation,
} from "./conversation.fixtures";
import states from "./conversation.states";
import { defineFlow } from "./mount";

const { strip } = standingFixture(composerStandingStates["S-newer-work-other"]!);

export default defineFlow(states, {
  view: ConversationTranscript,
  frame: "page",
  states: {
    "asks-open": openAskConversation,
    "asks-settled": settledAsksConversation,
    "asks-watched": watchedAsksConversation,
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
      props: {
        ...watchedConversation,
        watcher: {
          ...watchedConversation.watcher!,
          change:
            strip === undefined ? undefined : (
              <ZeropsNextStepStrip strip={strip} tint="olive" onOpen={() => {}} />
            ),
        },
      },
      route: { path: "/conversation", entry: "/conversation" },
    },
  },
});
