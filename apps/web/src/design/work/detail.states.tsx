import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { HqEnvironmentId } from "@t3tools/contracts";
import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import { runVersionLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { ChangeMetadataResponse, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { ChangeReviewView } from "~/components/zerops/review/ZeropsChangeReview";
import { WorkDetailView } from "~/components/zerops/work/WorkDetail";
import { WorkDropStep } from "~/components/zerops/work/WorkDropStep";
import type { ChangeWrite } from "~/components/zerops/work/workBar.logic";

import { defineFlow, stateElement } from "../mount";
import { minutesAgo } from "../time.fixtures";
import { workDeliveryFixtures } from "../work-delivery.fixtures";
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
  }: Pick<Detail, "line" | "links" | "onRecover" | "app"> & {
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
  line: { owner: "your Amos" },

  links: { ask: noAction },
});
const firstCheckedScenario = scenario(
  {
    ...checked,
    ...common,
    ...standingLiterals.mergeableAuthor,
    authorUserId: "amos",
    mateProjectId: "amos",
    work: { key: `c:${checked.repo}:${common.number}`, state: "checked", stands: null },
    acceptedVersion: { ...checked.acceptedVersion!, acceptedBy: "amos", acceptedAt: at },
  },
  "Amos",
  { line: readyScenario.props.line, links: readyScenario.props.links },
);
const draftModes = {
  draftMode: draftModeLiterals.all.draftMode,
  save: async () => {},
  recordMerge: noAction,
};
const dropped = {
  ...ready,
  ...standingLiterals.droppedInMate,
  state: "closed",
  closedBy: "theo",
  closedAt: minutesAgo(0),
} as const;
const droppedScenario = scenario(dropped, "Amos", {
  line: readyScenario.props.line,
  links: readyScenario.props.links,
});
const mergedScenario = scenario(
  {
    ...colleague,
    ...standingLiterals.mergedInMate,
    mateProjectId: "amos",
    state: "merged",
    work: { key: `c:${colleague.repo}:${colleague.number}`, state: "merged", stands: null },
  },
  "Amos",
  {
    line: { owner: "your Amos", words: "Merged" },
    links: { ask: noAction },
  },
);
const stagePlace = HqEnvironmentId.make("weather-stage");
const stageAddress: AppAddress = {
  key: "stage",
  kind: "stage",
  place: "stage",
  tab: "Stage",
  answers: "serves",
  host: "weather-stage.example",
  url: detailFrameUrl,
  line: ["Weather Wizard"],
  versionKey: undefined,
};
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
    line: readyScenario.props.line,
    links: readyScenario.props.links,
  },
);
const colleagueScenario = scenario(colleague, "Vira", {
  line: { owner: "Theo’s Vira" },

  links: { conversation: noAction },
});
const failed = scenario({ ...changeBarFixtures["bar-did-not-pass"].change, ...common }, "Amos", {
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

function deliveryDetail(key: keyof typeof workDeliveryFixtures) {
  const { change, release } = workDeliveryFixtures[key];
  return scenario(change, "Wren", {
    line: { owner: "your Wren" },
    links: {},
    app: { answer: { live: null, release } },
  });
}

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "detail-ready", label: "detail-ready" },
      { id: "detail-first-checked", label: "First Checked offers the mode choice" },
      { id: "detail-reread", label: "detail-reread" },
      { id: "detail-making", label: "detail-making" },
      { id: "detail-colleague", label: "detail-colleague" },
      { id: "detail-failed", label: "detail-failed" },
      { id: "detail-start-and-open", label: "detail-start-and-open" },
      { id: "detail-dropped", label: "detail-dropped" },
      { id: "detail-dropped-by", label: "detail-dropped-by" },
      { id: "detail-merged", label: "detail-merged" },
      { id: "detail-stage-building", label: "Stage builds this merge" },
      { id: "detail-stage-running", label: "This merge can be tried on Stage" },
      { id: "detail-look", label: "detail-look" },
      { id: "detail-look-starting", label: "detail-look-starting" },
      { id: "detail-outside-candidate", label: "detail-outside-candidate" },
      { id: "detail-not-production", label: "detail-not-production" },
      { id: "detail-history-unknown", label: "detail-history-unknown" },
      { id: "detail-live-untagged", label: "detail-live-untagged" },
    ],
  },
  {
    view: WorkDetailView,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    sheetWidth: 435,
    states: {
      "detail-ready": readyScenario,
      "detail-first-checked": {
        kind: "arrival",
        initial: { ...readyScenario.props, draftModes },
        props: {
          ...firstCheckedScenario.props,
          draftModes,
          reader: { ...firstCheckedScenario.props.reader, userId: "amos" },
        },
      },
      "detail-dropped": {
        ...droppedScenario,
        props: {
          ...droppedScenario.props,
          reader: { ...droppedScenario.props.reader, userId: "theo" },
        },
      },
      "detail-dropped-by": scenario(dropped, "Amos", { line: {}, links: {} }),
      "detail-merged": mergedScenario,
      "detail-stage-building": {
        kind: "arrival",
        initial: mergedScenario.props,
        props: {
          ...mergedScenario.props,
          stage: { kind: "building", place: stagePlace },
        },
      },
      "detail-stage-running": {
        kind: "arrival",
        initial: mergedScenario.props,
        props: {
          ...mergedScenario.props,
          deployedAddress: stageAddress,
          stage: {
            kind: "ahead",
            place: stagePlace,
            count: 3,
            liveTag: "v0.1.3",
            releaseTag: "v0.2.0",
            first: false,
            together: true,
          },
        },
      },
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
        line: { owner: "your Anya", words: "Making", time: "40m" },
        reviewRecord: { ...review, files: [], commits: [] },
        brief: "Keep the weather summary readable on phones.",
        links: { ask: noAction },
      }),
      "detail-colleague": colleagueScenario,
      "detail-outside-candidate": deliveryDetail("outside-candidate"),
      "detail-not-production": deliveryDetail("not-production"),
      "detail-history-unknown": deliveryDetail("history-unknown"),
      "detail-live-untagged": deliveryDetail("live-untagged"),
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

const readyRevision = ready.revision!;
const dropAction = {
  press: "drop",
  write: {
    kind: "close-reviewed-change",
    link: { appId: ready.appId, repo: ready.repo, number: ready.number },
    expectedHead: readyRevision.head,
    expectedText: readyRevision.text,
  },
} satisfies ChangeWrite;
const confirmDrop = {
  number: ready.number,
  work: { action: dropAction, change: ready, title: ready.title, mateName: "Amos" },
  onDrop: noAction,
  onKeep: noAction,
};
const dropStepFlow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "detail-confirm-drop", label: "detail-confirm-drop" },
      { id: "detail-confirm-task-drop", label: "detail-confirm-task-drop" },
    ],
  },
  {
    view: WorkDropStep,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    sheetWidth: 435,
    states: {
      "detail-confirm-drop": {
        ...confirmDrop,
        work: {
          ...confirmDrop.work,
          change: {
            ...ready,
            pullRequest: {
              state: "open",
              url: "https://github.com/acme/weather/pull/9",
              number: 9,
            },
          },
          waitingTitle: "Hourly rainfall",
        },
      },
      "detail-confirm-task-drop": {
        kind: "arrival",
        initial: confirmDrop,
        props: {
          ...confirmDrop,
          work: { ...confirmDrop.work, change: { ...ready, may: [...ready.may, "end-task"] } },
        },
      },
    },
  },
);

export default {
  "detail-ready": stateElement(flow, "detail-ready"),
  "detail-first-checked": stateElement(flow, "detail-first-checked"),
  "detail-reread": stateElement(flow, "detail-reread"),
  "detail-making": stateElement(flow, "detail-making"),
  "detail-colleague": stateElement(flow, "detail-colleague"),
  "detail-failed": stateElement(flow, "detail-failed"),
  "detail-start-and-open": stateElement(flow, "detail-start-and-open"),
  "detail-dropped": stateElement(flow, "detail-dropped"),
  "detail-dropped-by": stateElement(flow, "detail-dropped-by"),
  "detail-merged": stateElement(flow, "detail-merged"),
  "detail-stage-building": stateElement(flow, "detail-stage-building"),
  "detail-stage-running": stateElement(flow, "detail-stage-running"),
  "detail-confirm-drop": stateElement(dropStepFlow, "detail-confirm-drop"),
  "detail-confirm-task-drop": stateElement(dropStepFlow, "detail-confirm-task-drop"),
  "detail-look": stateElement(flow, "detail-look"),
  "detail-look-starting": stateElement(flow, "detail-look-starting"),
  "detail-outside-candidate": stateElement(flow, "detail-outside-candidate"),
  "detail-not-production": stateElement(flow, "detail-not-production"),
  "detail-history-unknown": stateElement(flow, "detail-history-unknown"),
  "detail-live-untagged": stateElement(flow, "detail-live-untagged"),
} satisfies WorkStates;
