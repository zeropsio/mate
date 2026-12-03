import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { ChangeMetadataResponse, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { WorkDetailView } from "~/components/zerops/work/WorkDetail";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import type { WorkStates } from "../workHarness";
import { changeBarFixtures } from "./bar.states";
import { detailFrameUrl } from "./detail-frame.fixtures";

const at = "2026-12-03T09:05:00Z";
const commits = [
  { sha: "1".repeat(40), subject: "Keep rain and wind visible together", authorName: "Amos", at },
];
const review = {
  files: [
    { path: "src/forecast.tsx", added: 34, deleted: 8, binary: false },
    { path: "src/forecast.css", added: 17, deleted: 4, binary: false },
  ],
  commits,
  filesTruncated: false,
  commitsTruncated: false,
  mergeBase: "2".repeat(40),
  conflictPaths: [],
} satisfies ChangeMetadataResponse["review"];

const comments = [
  "The three-day layout reads well at the smaller width.",
  "I checked that the warning stays visible at the top.",
].map((body, index): HqChangeComment => ({
  id: `forecast-comment-${index}`,
  authorUserId: "theo",
  authorMateProjectId: null,
  createdAt: at,
  body,
}));

const common = {
  appId: "weather-wizard",
  title: "Three-day forecast",
  body: "The forecast shows rain and wind together for the next three days. The current conditions stay at the top of the page.",
  number: 3,
};
const ready = {
  ...changeBarFixtures["bar-ready"].change,
  ...common,
  mateProjectId: "amos",
};
const making = {
  ...changeBarFixtures["bar-making"].change,
  ...common,
  title: "Forecast on small screens",
  body: "",
  mateProjectId: "anya",
  may: [],
};
const checked = changeBarFixtures["bar-colleague"].change;
const colleague = {
  ...checked,
  ...common,
  ...standingLiterals.mergeableOtherMerger,
  mateProjectId: "vira",
  authorUserId: "theo",
  acceptedVersion: {
    ...checked.acceptedVersion!,
    title: common.title,
    body: common.body,
    acceptedBy: "theo",
    acceptedAt: at,
  },
};

function address(change: HqChange, name: string): AppAddress {
  const version = change.acceptedVersion?.number;
  const place = version === undefined ? "draft" : "preview";
  return {
    key: place,
    host: "weather-wizard.example",
    url: detailFrameUrl,
    place,
    kind: place,
    mate: { projectId: change.mateProjectId, name },
    change: {
      repo: change.repo,
      number: change.number,
      ...(version === undefined ? {} : { preview: { kind: "version", number: version } }),
    },
    answers: "serves",
    tab: place,
    line: [change.title],
    versionKey: undefined,
  };
}

type Detail = ComponentProps<typeof WorkDetailView>;

const noAction = () => {};
function scenario(
  change: HqChange,
  mateName: string,
  props: Pick<Detail, "tab" | "owner" | "task" | "working" | "links">,
) {
  const shown: Detail = {
    ...props,
    detail: { change, review },
    mate: {
      name: mateName,
      tint: mateName === "Anya" ? "olive" : mateName === "Vira" ? "violet" : "sky",
      mine: props.links.ask !== undefined,
    },
    reader: {
      mateName,
      clock: (value) =>
        new Date(value).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Prague",
        }),
      person: (id) => (id === "theo" ? "Theo" : undefined),
    },
    review: {
      commits: { kind: "read", value: commits },
      comments: { state: { kind: "read", comments: change === colleague ? comments : [] } },
    },
    addresses: [address(change, mateName)],
    operation: {
      blocked: false,
      press: async () => {},
      reason: undefined,
      request: undefined,
      reread: undefined,
      retry: undefined,
    },
    onBack: noAction,
  };
  return { kind: "arrival" as const, initial: { ...shown, addresses: [] }, props: shown };
}

const colleagueScenario = scenario(colleague, "Vira", {
  tab: "preview",
  owner: "Theo’s Vira",
  working: false,
  task: null,
  links: { conversation: noAction },
});
const failed = scenario({ ...changeBarFixtures["bar-did-not-pass"].change, ...common }, "Amos", {
  tab: "draft",
  owner: "your Amos",
  working: false,
  task: null,
  links: { ask: noAction },
});

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "detail-ready", label: "detail-ready" },
      { id: "detail-making", label: "detail-making" },
      { id: "detail-colleague", label: "detail-colleague" },
      { id: "detail-failed", label: "detail-failed" },
      { id: "detail-start-and-open", label: "detail-start-and-open" },
    ],
  },
  {
    view: WorkDetailView,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      "detail-ready": scenario(ready, "Amos", {
        tab: "draft",
        owner: "your Amos",
        working: false,
        task: null,
        links: { ask: noAction },
      }),
      "detail-making": scenario(making, "Anya", {
        tab: "draft",
        owner: "your Anya",
        working: true,
        task: { age: "12m", worked: null, brief: "Keep the weather summary readable on phones." },
        links: { ask: noAction },
      }),
      "detail-colleague": colleagueScenario,
      "detail-failed": { ...failed, props: { ...failed.props, addresses: [] } },
      "detail-start-and-open": {
        kind: "arrival",
        initial: colleagueScenario.initial,
        props: {
          ...colleagueScenario.initial,
          preview: {
            location: {
              to: "/view/$groupId",
              params: { groupId: colleague.appId },
              search: { from: "application", repository: colleague.repo, number: colleague.number },
            },
            run: { kind: "start" },
            onStart: noAction,
          },
        },
      },
    },
  },
);

export default {
  "detail-ready": stateElement(flow, "detail-ready"),
  "detail-making": stateElement(flow, "detail-making"),
  "detail-colleague": stateElement(flow, "detail-colleague"),
  "detail-failed": stateElement(flow, "detail-failed"),
  "detail-start-and-open": stateElement(flow, "detail-start-and-open"),
} satisfies WorkStates;
