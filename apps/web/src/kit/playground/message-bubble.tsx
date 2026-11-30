import { MessageBubble } from "~/components/ui/message-bubble";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "message-bubble",
  name: "MessageBubble",
  imports: 'import { MessageBubble } from "~/components/ui/message-bubble";',
  controls: {
    queued: { kind: "boolean", note: "the person's words waiting for the running turn" },
    words: { kind: "text" },
  },
  initial: {
    queued: false,
    words: "Can you put the pricing page live once the tests pass?",
  },
  render: ({ queued, words }) => (
    <div className="flex w-96 justify-end">
      <MessageBubble className="max-w-4/5" queued={queued}>
        {words}
      </MessageBubble>
    </div>
  ),
  jsx: ({ queued, words }) => jsxElement("MessageBubble", { queued }, words, { queued: false }),
  usage: {
    do: ["Draw the person's own words with it, on their side of the conversation."],
    dont: [
      "Draw a message's ground, edge or round by hand.",
      "Put anyone else's words in a bubble: a Mate's and a named voice's stand as plain text.",
    ],
  },
});
