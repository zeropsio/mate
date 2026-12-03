import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ComponentProps } from "react";

import { PreviewWindowFrame } from "~/components/zerops/previewWindow/PreviewWindowPage";
import type { WorkPreviewWindowView } from "~/components/zerops/previewWindow/previewWindow.logic";
import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { changeBarFixtures } from "./bar.states";
import { detailFrameUrl } from "./detail-frame.fixtures";

type Frame = ComponentProps<typeof PreviewWindowFrame>;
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
  tab: "Draft",
  line: ["Draft", title, "#3"],
  versionKey: "weather-3",
};

export const fullpageRunning = {
  back: { go: press },
  groupName: "Weather Wizard",
  phase: "draft",
  title,
  number: 3,
  bar: {
    ...ready,
    change: { ...ready.change, title, number: 3 },
    reader: { ...ready.reader, mateName: "Amos" },
    onPress: press,
  },
} satisfies Omit<Frame, "view">;

const checked = {
  back: { sourceMateName: "Anya", go: press },
  phase: "preview",
  title: acceptedTitle,
  number: 8,
  bar: {
    ...accepted,
    change: { ...accepted.change, title: acceptedTitle, number: 8 },
    onPress: press,
  },
  onStart: press,
  onStop: press,
} satisfies Omit<Frame, "view">;

const stage: AppAddress = {
  ...draft,
  key: "stage.delete-me.example",
  host: "stage.delete-me.example",
  kind: "stage",
  place: "stage",
  tab: "Stage",
  url: new URL("./stage-preview.htm?no-inline", import.meta.url).href,
};

const live: AppAddress = {
  ...stage,
  key: "delete-me.example",
  host: "delete-me.example",
  kind: "production",
  place: "production",
  tab: "Production v0.2.0",
  line: ["Production", "v0.2.0"],
  url: new URL("./live-preview.htm?no-inline", import.meta.url).href,
};

const states = [
  { id: "fullpage-running", label: "fullpage-running", shows: "running" },
  { id: "fullpage-opening", label: "fullpage-opening", shows: "opening" },
  { id: "fullpage-starting", label: "fullpage-starting", shows: "starting" },
  { id: "fullpage-stopped", label: "fullpage-stopped", shows: "stopped" },
  { id: "fullpage-did-not-start", label: "fullpage-did-not-start", shows: "did-not-start" },
  { id: "fullpage-stage", label: "fullpage-stage", shows: "running" },
  { id: "fullpage-live", label: "fullpage-live", shows: "running" },
] as const;

const flow = defineFlow<(typeof states)[number], Frame, WorkPreviewWindowView["kind"]>(
  { title: workStates.title, area: workStates.area, states },
  {
    view: PreviewWindowFrame,
    frame: "page",
    states: {
      "fullpage-running": {
        kind: "arrival",
        initial: { ...fullpageRunning, bar: undefined, view: { kind: "opening" } },
        props: { ...fullpageRunning, view: { kind: "running", target: draft } },
      },
      "fullpage-opening": { ...fullpageRunning, view: { kind: "opening" } },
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
        back: checked.back,
        phase: "stage",
        title: "Stage",
        view: { kind: "running", target: stage },
      },
      "fullpage-live": {
        back: checked.back,
        phase: "production",
        title: "v0.2.0",
        view: { kind: "running", target: live },
      },
    },
  },
);

export default Object.fromEntries(states.map(({ id }) => [id, stateElement(flow, id)]));
