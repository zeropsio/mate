import type { ComponentProps } from "react";

import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { TurnReport } from "~/components/chat/TurnReport";

import { draftAddressReport, resolveReportAddress, twoDraftReport } from "./change-rows.fixtures";
import { defineFlow } from "./mount";
import states from "./turn-report.states";

function Report(props: ComponentProps<typeof TurnReport>) {
  return (
    <ServiceBrowserScope
      threadRef={null}
      services={undefined}
      resolveDraftAddress={resolveReportAddress}
    >
      <TurnReport {...props} />
    </ServiceBrowserScope>
  );
}

export default defineFlow(states, {
  view: Report,
  frame: "conversation",
  states: { "two-drafts": twoDraftReport, "draft-address": draftAddressReport },
});
