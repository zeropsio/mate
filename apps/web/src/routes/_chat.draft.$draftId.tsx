import { createFileRoute } from "@tanstack/react-router";
import { DraftConversation } from "./-draftConversation";
import { DraftId } from "../composerDraftId";

/** A new conversation this browser holds, by its draft's id (`DraftConversation`). */
export const Route = createFileRoute("/_chat/draft/$draftId")({
  component: function DraftChatThreadRouteView() {
    const { draftId } = Route.useParams();
    return <DraftConversation draftId={DraftId.make(draftId)} />;
  },
});
