import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { PreviewPicture } from "~/components/zerops/preview/PreviewFrame";
import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const url = new URL("./live-preview.htm?no-inline", import.meta.url);
const live = workFixture(
  { production: 30 },
  {
    arriveAfterPaint: true,
    livePicture: { url },
    earlierLive: [
      { tag: "v1.1.9", numbers: [100, 104] },
      { tag: "v1.1.8", numbers: [] },
      { tag: "v1.1.7", numbers: [108] },
      { tag: "v1.1.6", numbers: [112] },
      { tag: "v1.1.5", numbers: [116] },
      { tag: "v1.1.4", numbers: [] },
      { tag: "v1.1.3", numbers: [120] },
    ],
  },
);
const unknownMembership = workFixture(
  { production: 1 },
  { arriveAfterPaint: true, liveMembershipUnknown: true, shared: true },
);
const stopped = workFixture({ production: 1 }, { livePicture: { url, stopped: true } });
const empty = workFixture({ draft: 1, stage: 2 }, { production: false });
const environmentId = EnvironmentId.make("work-design");
const thread = (id: string) => ({ environmentId, threadId: ThreadId.make(id) });
const panel = { frame: "panel", panel: { kind: "work", mate: undefined } } as const;

const page = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "live", label: "live" },
      { id: "live-look", label: "live-look" },
      { id: "live-membership-unknown", label: "live-membership-unknown" },
      { id: "live-not-yet", label: "live-not-yet" },
      { id: "picture-stopped", label: "picture-stopped" },
    ],
  },
  {
    ...panel,
    view: WorkPage,
    states: {
      live: {
        kind: "evidence",
        props: {
          target: { groupId: live.app.id, tab: "production" },
          threadRef: thread("live"),
        },
        evidence: live.evidence,
      },
      "live-look": {
        kind: "evidence",
        props: {
          target: { groupId: live.app.id, tab: "production", look: { host: url.hostname } },
          threadRef: thread("live-look"),
        },
        evidence: live.evidence,
      },
      "live-membership-unknown": {
        kind: "evidence",
        props: {
          target: { groupId: unknownMembership.app.id, tab: "production" },
          threadRef: thread("live-membership-unknown"),
        },
        evidence: unknownMembership.evidence,
      },
      "live-not-yet": {
        kind: "evidence",
        props: {
          target: { groupId: empty.app.id, tab: "draft" },
          threadRef: thread("live-not-yet"),
        },
        evidence: empty.evidence,
      },
      "picture-stopped": {
        kind: "evidence",
        props: {
          target: { groupId: stopped.app.id, tab: "production" },
          threadRef: thread("picture-stopped"),
        },
        evidence: stopped.evidence,
      },
    },
  },
);

const address: AppAddress = {
  key: url.hostname,
  host: url.hostname,
  url: url.href,
  place: "production",
  kind: "production",
  answers: "serves",
  tab: "Live",
  line: ["Live"],
  versionKey: undefined,
};
const loading = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [{ id: "picture-loading", label: "picture-loading" }],
  },
  {
    ...panel,
    view: PreviewPicture,
    states: {
      "picture-loading": {
        fullPage: {
          to: "/view/$groupId",
          params: { groupId: live.app.id },
          search: { from: "application", at: address.host },
        },
        state: { kind: "loading", address },
      },
    },
  },
);

export default {
  live: stateElement(page, "live"),
  "live-look": stateElement(page, "live-look"),
  "live-membership-unknown": stateElement(page, "live-membership-unknown"),
  "live-not-yet": stateElement(page, "live-not-yet"),
  "picture-loading": stateElement(loading, "picture-loading"),
  "picture-stopped": stateElement(page, "picture-stopped"),
};
