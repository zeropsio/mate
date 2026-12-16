import type { ComponentProps } from "react";

import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { TurnReport } from "~/components/chat/TurnReport";

import {
  brokenReport,
  mergedAutomaticallyReport,
  mergedLiveReport,
  partsRunningReport,
  previewBuildingReport,
  previewFailedReport,
  reportBrowser,
  resolveReportAddress,
  standupStoppedReport,
  standupWaitsOnSetupReport,
  twoDraftReport,
} from "./change-rows.fixtures";
import { defineFlow, type FlowEvidence } from "./mount";
import {
  draftlessDeployReport,
  mergedBesideCardReport,
  mergedBuiltAwaitingReport,
  mergedBuiltReport,
} from "./result-parts.fixtures";
import states from "./turn-report.states";

type ReportProps = ComponentProps<typeof TurnReport>;

function Report(props: ReportProps) {
  return (
    <ServiceBrowserScope {...reportBrowser} resolveDraftAddress={resolveReportAddress}>
      <TurnReport {...props} />
    </ServiceBrowserScope>
  );
}

/** A reader outside an account: a change's card reads the session, and finds no places to name. */
const OUTSIDE_ACCOUNT: FlowEvidence = { viewer: { user: null, activeOrganization: null } };
const outside = (props: ReportProps) =>
  ({ kind: "evidence", props, evidence: OUTSIDE_ACCOUNT }) as const;

export default defineFlow(states, {
  view: Report,
  frame: "conversation",
  states: {
    "merged-automatically": outside(mergedAutomaticallyReport),
    "merged-live": outside(mergedLiveReport),
    "preview-building": outside(previewBuildingReport),
    "preview-failed": outside(previewFailedReport),
    "two-drafts": outside(twoDraftReport),
    "standup-stopped": standupStoppedReport,
    "standup-setup-change": standupWaitsOnSetupReport,
    "parts-running": partsRunningReport,
    "merged-beside-card": mergedBesideCardReport,
    "merged-built": mergedBuiltReport,
    "merged-built-awaiting": mergedBuiltAwaitingReport,
    "draftless-deploy": draftlessDeployReport,
    broken: brokenReport,
  },
});
