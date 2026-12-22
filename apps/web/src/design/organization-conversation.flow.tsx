import type { ComponentProps } from "react";

import { OrganizationConversationView } from "~/components/zerops/OrganizationConversation";

import { defineFlow } from "./mount";
import states from "./organization-conversation.states";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof OrganizationConversationView>
>(states, {
  view: OrganizationConversationView,
  frame: "page",
  states: { opening: { member: true }, "not-a-member": { member: false } },
});
