import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { PreviewPicture } from "~/components/zerops/preview/PreviewFrame";
import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const url = new URL("./live-preview.htm?no-inline", import.meta.url);
const live = workFixture({ production: 30 }, { arriveAfterPaint: true, livePicture: { url } });
const stopped = workFixture({ production: 1 }, { livePicture: { url, stopped: true } });
const empty = workFixture({ draft: 1, stage: 2 }, { production: false });
const mine = workFixture(
  { draft: 6, preview: 3, production: 30 },
  { shared: true, arriveAfterPaint: true, merge: { picture: url } },
);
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
      { id: "live-not-yet", label: "live-not-yet" },
      { id: "live-mine", label: "live-mine" },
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
      "live-not-yet": {
        kind: "evidence",
        props: {
          target: { groupId: empty.app.id, tab: "draft" },
          threadRef: thread("live-not-yet"),
        },
        evidence: empty.evidence,
      },
      "live-mine": {
        kind: "evidence",
        props: {
          target: { groupId: mine.app.id, tab: "production" },
          threadRef: thread("live-mine"),
        },
        evidence: { ...mine.evidence, workMine: { groupId: mine.app.id, mine: true } },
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
  "live-not-yet": stateElement(page, "live-not-yet"),
  "live-mine": stateElement(page, "live-mine"),
  "picture-loading": stateElement(loading, "picture-loading"),
  "picture-stopped": stateElement(page, "picture-stopped"),
};
