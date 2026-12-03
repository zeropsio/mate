import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ComponentProps } from "react";

import { PreviewFrame } from "~/components/zerops/preview/PreviewFrame";
import type { WorkPreviewWindowView } from "~/components/zerops/previewWindow/previewWindow.logic";
import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { changeBarFixtures } from "./bar.states";
import { detailFrameUrl } from "./detail-frame.fixtures";

type Frame = Extract<ComponentProps<typeof PreviewFrame>, { size: "full" }>;
const press = () => {};
const title = "Give Weather Wizard a wizarding-school almanac theme";
const ready = changeBarFixtures["bar-ready"];
const accepted = changeBarFixtures["bar-accepted"];
const acceptedTitle = "Empty the trash after 30 days";

const draft: AppAddress = {
  key: "weather-wizard.example",
  host: "weather-wizard.example",
  url: detailFrameUrl,
  place: "draft",
  kind: "draft",
  answers: "serves",
  tab: "Working on #3",
  line: ["Working on", title, "#3"],
  change: { repo: ready.change.repo, number: 3 },
  mate: { projectId: ready.change.mateProjectId, name: "Amos" },
  versionKey: "weather-3",
};

const preview: AppAddress = {
  key: "preview.delete-me.example",
  host: "preview.delete-me.example",
  url: new URL("./stage-preview.htm?no-inline", import.meta.url).href,
  kind: "preview",
  place: "preview",
  answers: "serves",
  tab: "Checked · Anya v1",
  line: ["Checked", acceptedTitle, "version 1", "accepted 06:20"],
  change: { repo: accepted.change.repo, number: 8, preview: { kind: "version", number: 1 } },
  mate: { projectId: accepted.change.mateProjectId, name: "Anya" },
  versionKey: "delete-8:1",
};

const stage: AppAddress = {
  key: "stage.delete-me.example",
  host: "stage.delete-me.example",
  url: preview.url,
  kind: "stage",
  place: "stage",
  answers: "serves",
  tab: "Merged · Stage",
  line: ["Merged", acceptedTitle, "merged 07:02"],
  versionKey: "stage-8",
};

const live: AppAddress = {
  key: "delete-me.example",
  host: "delete-me.example",
  url: new URL("./live-preview.htm?no-inline", import.meta.url).href,
  kind: "production",
  place: "production",
  answers: "serves",
  tab: "Live v0.2.0",
  line: ["Live", "v0.2.0", "09:20"],
  versionKey: "v0.2.0",
};

const colleagues = [
  {
    key: "sort.delete-me.example",
    host: "sort.delete-me.example",
    title: "Sort deleted items by date",
    number: 11,
    projectId: "finch-mate",
    name: "Finch",
  },
  {
    key: "keys.delete-me.example",
    host: "keys.delete-me.example",
    title: "Move tasks with the keyboard",
    number: 14,
    projectId: "automated-mate",
    name: "Aria",
  },
].map(({ key, host, title, number, projectId, name }): AppAddress => ({
  ...draft,
  key,
  host,
  tab: `Working on #${number}`,
  line: ["Working on", title, `#${number}`],
  change: { repo: ready.change.repo, number },
  mate: { projectId, name },
  versionKey: `work-${number}`,
}));

const places = [draft, preview, stage, live];
const base = {
  size: "full",
  addresses: places,
  back: { label: "Anya", go: press },
  groupName: "Delete Me",
  onPlace: press,
  width: { choice: "fit", onChoice: press },
} satisfies Omit<Frame, "view">;

export const fullpageRunning = {
  ...base,
  back: { label: "Amos", go: press },
  work: {
    title,
    number: 3,
    bar: {
      ...ready,
      change: { ...ready.change, title, number: 3 },
      reader: { ...ready.reader, mateName: "Amos" },
      onPress: press,
    },
  },
} satisfies Omit<Frame, "view">;

const checked = {
  ...base,
  work: {
    title: acceptedTitle,
    number: 8,
    bar: {
      ...accepted,
      change: { ...accepted.change, title: acceptedTitle, number: 8 },
      onPress: press,
    },
  },
  onStart: press,
  onStop: press,
} satisfies Omit<Frame, "view">;

const states = [
  { id: "fullpage-running", label: "fullpage-running", shows: "running" },
  { id: "fullpage-opening", label: "fullpage-opening", shows: "opening" },
  { id: "fullpage-starting", label: "fullpage-starting", shows: "starting" },
  { id: "fullpage-stopped", label: "fullpage-stopped", shows: "stopped" },
  { id: "fullpage-did-not-start", label: "fullpage-did-not-start", shows: "did-not-start" },
  { id: "fullpage-stage", label: "fullpage-stage", shows: "running" },
  { id: "fullpage-live", label: "fullpage-live", shows: "running" },
  { id: "fullpage-one-place", label: "fullpage-one-place", shows: "running" },
  { id: "fullpage-four", label: "fullpage-four", shows: "running" },
  { id: "fullpage-many", label: "fullpage-many", shows: "running" },
  { id: "fullpage-narrow", label: "fullpage-narrow", shows: "running" },
  { id: "fullpage-narrow-places", label: "fullpage-narrow-places", shows: "running" },
  { id: "fullpage-short", label: "fullpage-short", shows: "running" },
  { id: "fullpage-phone", label: "fullpage-phone", shows: "running" },
  { id: "fullpage-tablet", label: "fullpage-tablet", shows: "running" },
  { id: "fullpage-laptop", label: "fullpage-laptop", shows: "running" },
  { id: "fullpage-desktop-scaled", label: "fullpage-desktop-scaled", shows: "running" },
] as const;

const liveFrame = { ...base, view: { kind: "running", target: live } } satisfies Frame;
const draftFrame = { ...fullpageRunning, view: { kind: "running", target: draft } } satisfies Frame;
const liveArrival = {
  kind: "arrival",
  initial: { ...base, addresses: [], view: { kind: "reading" } },
  props: liveFrame,
} as const;
const narrowArrival = {
  ...liveArrival,
  props: { ...liveFrame, width: { ...base.width, choice: "tablet" } },
} as const;

const flow = defineFlow<(typeof states)[number], Frame, WorkPreviewWindowView["kind"]>(
  { title: workStates.title, area: workStates.area, states },
  {
    view: PreviewFrame,
    frame: "page",
    states: {
      "fullpage-running": {
        kind: "arrival",
        initial: {
          ...fullpageRunning,
          addresses: [],
          work: { title, number: 3 },
          view: { kind: "opening" },
        },
        props: draftFrame,
      },
      "fullpage-opening": {
        ...fullpageRunning,
        addresses: [preview, stage, live],
        view: { kind: "opening" },
      },
      "fullpage-starting": {
        kind: "arrival",
        initial: { ...checked, view: { kind: "starting" } },
        props: { ...checked, view: { kind: "starting", phase: "checkout", stop: "run-8" } },
      },
      "fullpage-stopped": { ...checked, view: { kind: "stopped", start: true } },
      "fullpage-did-not-start": {
        ...checked,
        view: {
          kind: "did-not-start",
          reason: "The dev server did not answer on its port.",
          start: true,
        },
      },
      "fullpage-stage": {
        ...base,
        addresses: [preview, stage, live],
        view: { kind: "running", target: stage },
      },
      "fullpage-live": liveArrival,
      "fullpage-one-place": { ...liveFrame, addresses: [live] },
      "fullpage-four": { ...base, view: { kind: "running", target: stage } },
      "fullpage-many": {
        ...draftFrame,
        addresses: [draft, ...colleagues, preview, stage, live],
        mateOf: (projectId) =>
          projectId === draft.mate?.projectId
            ? { tint: "slate", shape: "squircle" }
            : projectId === "finch-mate"
              ? { tint: "sky", shape: "pick" }
              : { tint: "amber", shape: "hexagon", automated: true },
      },
      "fullpage-narrow": narrowArrival,
      "fullpage-narrow-places": narrowArrival,
      "fullpage-short": draftFrame,
      "fullpage-phone": { ...liveFrame, width: { ...base.width, choice: "phone" } },
      "fullpage-tablet": { ...liveFrame, width: { ...base.width, choice: "tablet" } },
      "fullpage-laptop": { ...liveFrame, width: { ...base.width, choice: "laptop" } },
      "fullpage-desktop-scaled": { ...liveFrame, width: { ...base.width, choice: "desktop" } },
    },
  },
);

export default {
  ...Object.fromEntries(states.map(({ id }) => [id, stateElement(flow, id)])),
  "fullpage-short": <div className="max-w-5xl">{stateElement(flow, "fullpage-short")}</div>,
};
