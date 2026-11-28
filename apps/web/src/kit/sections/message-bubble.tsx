import { MessageBubble } from "~/components/ui/message-bubble";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

function MessageBubbleSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="The person's words are the conversation's one bubble; everyone else's stand as plain text."
        title="The person's words"
      >
        <SpecimenGrid size="lg">
          <Specimen label="default" note="On their side">
            <div className="flex w-full justify-end">
              <MessageBubble className="max-w-4/5">
                Can you put the pricing page live once the tests pass?
              </MessageBubble>
            </div>
          </Specimen>
          <Specimen label="queued" note="Waiting for the running turn">
            <div className="flex w-full justify-end">
              <MessageBubble className="max-w-4/5" queued>
                And add the footer link too.
              </MessageBubble>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "message-bubble",
  title: "MessageBubble",
  purpose: "The person's own words in a conversation.",
  group: "Kit",
  kind: "Containers",
  source: "apps/web/src/components/ui/message-bubble.tsx",
  render: () => <MessageBubbleSpecimens />,
});
