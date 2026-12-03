import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { runVersionLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { ChangeMetadataResponse, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { ChangeReviewView } from "~/components/zerops/review/ZeropsChangeReview";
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
  {
    brief,
    reviewRecord = review,
    ...props
  }: Pick<Detail, "tab" | "line" | "links" | "onRecover"> & {
    readonly brief?: string;
    readonly reviewRecord?: typeof review;
  },
) {
  const shown: Detail = {
    ...props,
    change,
    mate: {
      name: mateName,
      tint: mateName === "Anya" ? "olive" : mateName === "Vira" ? "violet" : "sky",
      mine: props.links.ask !== undefined,
    },
    reader: {
      mateName,
      person: (id) => (id === "theo" ? "Theo" : undefined),
    },
    sections: (
      <ChangeReviewView
        brief={brief}
        commits={{ kind: "read", value: reviewRecord.commits }}
        comments={{ state: { kind: "read", comments: change === colleague ? comments : [] } }}
        detail={{ change, review: reviewRecord }}
        frame="panel"
        mateName={mateName}
        onClose={noAction}
        panelHeader={null}
      />
    ),
    addresses: [address(change, mateName)],
    preview: {
      location: {
        to: "/view/$groupId",
        params: { groupId: change.appId },
        search: { from: "application", repository: change.repo, number: change.number },
      },
      read: "ready",
      version: {},
      onOpen: noAction,
      onStart: () => undefined,
    },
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
  return {
    kind: "arrival" as const,
    initial: { ...shown, addresses: [], preview: { ...shown.preview, read: "reading" as const } },
    props: shown,
  };
}

const readyScenario = scenario(ready, "Amos", {
  tab: "draft",
  line: { owner: "your Amos" },

  links: { ask: noAction },
});
const rereadScenario = scenario(
  {
    ...ready,
    body: [
      ready.body,
      "Each day now shows a morning, afternoon and evening forecast. The rain chance and wind speed stay together so readers can compare them without opening the hourly view.",
      "On phones, the current conditions still appear above the forecast. The warning shares that space and stays visible when the forecast wraps to a second line.",
      "The hourly view still shows the observation time and location. When the station has no recent observation, it shows the last available reading with its time.",
    ].join("\n\n"),
  },
  "Amos",
  {
    tab: readyScenario.props.tab,
    line: readyScenario.props.line,
    links: readyScenario.props.links,
  },
);
const colleagueScenario = scenario(colleague, "Vira", {
  tab: "preview",
  line: { owner: "Theo’s Vira" },

  links: { conversation: noAction },
});
const failed = scenario({ ...changeBarFixtures["bar-did-not-pass"].change, ...common }, "Amos", {
  tab: "draft",
  line: { owner: "your Amos" },

  links: { ask: noAction },
  onRecover: noAction,
});
const startingRun = {
  ...runVersionLiterals.starting,
  change: colleague.number,
  version: colleague.acceptedVersion.number,
  commit: colleague.acceptedVersion.builtTree ?? runVersionLiterals.starting.commit,
};
const starting = {
  ...colleagueScenario.props,
  addresses: [],
  preview: {
    ...colleagueScenario.props.preview,
    onBack: noAction,
    onStop: noAction,
  },
} satisfies Detail;

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "detail-ready", label: "detail-ready" },
      { id: "detail-reread", label: "detail-reread" },
      { id: "detail-making", label: "detail-making" },
      { id: "detail-colleague", label: "detail-colleague" },
      { id: "detail-failed", label: "detail-failed" },
      { id: "detail-start-and-open", label: "detail-start-and-open" },
      { id: "detail-look", label: "detail-look" },
      { id: "detail-look-starting", label: "detail-look-starting" },
    ],
  },
  {
    view: WorkDetailView,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      "detail-ready": readyScenario,
      "detail-reread": {
        ...rereadScenario,
        props: {
          ...rereadScenario.props,
          operation: {
            ...rereadScenario.props.operation,
            blocked: true,
            reason: "HQ is not answering right now.",
            reread: noAction,
          },
        },
      },
      "detail-making": scenario(making, "Anya", {
        tab: "draft",
        line: { owner: "your Anya", words: "Making", time: "40m" },
        reviewRecord: { ...review, files: [], commits: [] },
        brief: "Keep the weather summary readable on phones.",
        links: { ask: noAction },
      }),
      "detail-colleague": colleagueScenario,
      "detail-failed": { ...failed, props: { ...failed.props, addresses: [] } },
      "detail-start-and-open": {
        kind: "arrival",
        initial: colleagueScenario.initial,
        props: {
          ...colleagueScenario.props,
          addresses: [],
          preview: {
            ...colleagueScenario.props.preview,
            version: { offer: { kind: "start" } },
          },
        },
      },
      "detail-look": {
        ...readyScenario,
        initial: {
          ...readyScenario.initial,
          preview: { ...readyScenario.initial.preview, onBack: noAction },
        },
        props: {
          ...readyScenario.props,
          preview: { ...readyScenario.props.preview, onBack: noAction },
        },
      },
      "detail-look-starting": {
        kind: "arrival",
        initial: {
          ...starting,
          preview: { ...starting.preview, version: { launch: { kind: "waiting" } } },
        },
        props: {
          ...starting,
          preview: {
            ...starting.preview,
            version: {
              run: startingRun,
              offer: {
                kind: "active",
                running: false,
                stop: startingRun.id,
                addresses: [],
                line: ["Starting"],
              },
            },
          },
        },
      },
    },
  },
);

export default {
  "detail-ready": stateElement(flow, "detail-ready"),
  "detail-reread": stateElement(flow, "detail-reread"),
  "detail-making": stateElement(flow, "detail-making"),
  "detail-colleague": stateElement(flow, "detail-colleague"),
  "detail-failed": stateElement(flow, "detail-failed"),
  "detail-start-and-open": stateElement(flow, "detail-start-and-open"),
  "detail-look": stateElement(flow, "detail-look"),
  "detail-look-starting": stateElement(flow, "detail-look-starting"),
} satisfies WorkStates;
