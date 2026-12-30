import type { ComponentProps } from "react";

import { OrganizationAddressView } from "~/components/zerops/OrganizationAddress";

import { defineFlow } from "./mount";
import states from "./organization-address.states";

const email = "dana@example.com";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof OrganizationAddressView>
>(states, {
  view: OrganizationAddressView,
  frame: "page",
  states: {
    "organization-opening": { subject: "home", member: true, email },
    "organization-not-a-member": { subject: "home", member: false, email },
    "conversation-opening": { subject: "conversation", member: true, email },
    "conversation-not-a-member": { subject: "conversation", member: false, email },
    "release-ask-opening": { subject: "release-ask", member: true, email },
    "release-ask-not-a-member": { subject: "release-ask", member: false, email },
    "computers-opening": { subject: "computers", member: true, email },
    "computers-not-a-member": { subject: "computers", member: false, email },
  },
});
