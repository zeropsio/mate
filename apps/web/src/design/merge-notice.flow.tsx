import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { MergeNotice } from "~/components/zerops/process/__fixtures__/mergeTakenBack";

import { tryAnswerConversation } from "./conversation.fixtures";
import states from "./merge-notice.states";
import { defineFlow, withRunCards } from "./mount";

const Transcript = withRunCards(ConversationTranscript, (props) => props.timeline.timeline);

/** Another Mate's conversation, opened right after the press. */
function Elsewhere({ notice }: { readonly notice: "merging" | "taken-back" | undefined }) {
  return (
    <MergeNotice notice={notice}>
      {/* The conversation fills a column of its page's height, which the notice's frame is not. */}
      <div className="flex h-full flex-col">
        <Transcript {...tryAnswerConversation} />
      </div>
    </MergeNotice>
  );
}

const elsewhere = (notice: "merging" | "taken-back" | undefined) => ({
  kind: "route" as const,
  props: { notice },
  route: { path: "/conversation", entry: "/conversation" } as const,
});

export default defineFlow(states, {
  view: Elsewhere,
  frame: "toast",
  states: {
    elsewhere: elsewhere("merging"),
    "elsewhere-taken-back": elsewhere("taken-back"),
    "elsewhere-today": elsewhere(undefined),
  },
});
