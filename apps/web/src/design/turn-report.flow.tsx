import type { ComponentProps } from "react";

import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { TurnReport } from "~/components/chat/TurnReport";

import {
  acceptedBySettingReport,
  askMergeReport,
  brokenReport,
  draftAddressReport,
  mergedAutomaticallyReport,
  mergedLiveHistoryReport,
  mergedLiveReport,
  mergedOnStageReport,
  previewBuildingReport,
  previewFailedReport,
  readingWorkReport,
  resolveReportAddress,
  standupStoppedReport,
  standupWaitsOnSetupReport,
  twoDraftReport,
  workWithoutVerdictReport,
} from "./change-rows.fixtures";
import { defineFlow } from "./mount";
import states from "./turn-report.states";

function Report(props: ComponentProps<typeof TurnReport>) {
  return (
    <ServiceBrowserScope threadRef={null} addresses={[]} resolveDraftAddress={resolveReportAddress}>
      <TurnReport {...props} />
    </ServiceBrowserScope>
  );
}

export default defineFlow(states, {
  view: Report,
  frame: "conversation",
  states: {
    "accepted-by-setting": acceptedBySettingReport,
    "ask-to-merge": askMergeReport,
    "merged-automatically": mergedAutomaticallyReport,
    "merged-live": mergedLiveReport,
    "reading-work": readingWorkReport,
    "work-without-verdict": workWithoutVerdictReport,
    "merged-stage": mergedOnStageReport,
    "merged-live-history": { ...mergedLiveHistoryReport, unfolded: true },
    "preview-building": previewBuildingReport,
    "preview-failed": previewFailedReport,
    "two-drafts": twoDraftReport,
    "draft-address": draftAddressReport,
    "standup-stopped": standupStoppedReport,
    "standup-setup-change": standupWaitsOnSetupReport,
    broken: brokenReport,
  },
});
