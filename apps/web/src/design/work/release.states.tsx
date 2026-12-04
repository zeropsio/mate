import { changeWorkKey } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { HqEnvironmentId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { ReleaseReviewView } from "~/components/zerops/review/ZeropsReleaseReview";
import { MergedReleaseStepView } from "~/components/zerops/work/MergedStep";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";
import { releaseManyRows } from "./release.fixtures";

const noAction = () => {};
const tag = "v0.2.0";
const previous = "v0.1.3";
const picture = new URL("./stage-preview.htm?no-inline", import.meta.url);
const { app, changes, offered, work } = workFixture(
  { stage: 3, production: 1 },
  { merge: { picture, offerCount: 2 } },
);
const carries = offered.map(({ repo, number, title }) => {
  const key = changeWorkKey(repo, number);
  const row = work.rows.get(key);
  const detail = changes.find((change) => change.repo === repo && change.number === number);
  return {
    key,
    title,
    work: row,
    change: { repository: repo, number },
    mateProjectId: detail?.mateProjectId ?? undefined,
    mergedAt: detail?.mergedAt ?? undefined,
    stage: "on-stage",
    sub: "",
  } as const;
});
const now = "2026-12-02T13:03:00Z";
const reason = "Build commands from zerops.yml failed";
const stagePlace = HqEnvironmentId.make("delete-me-stage");
const release: ComponentProps<typeof ReleaseReviewView> = {
  renderPanel: (content) => (
    <MergedReleaseStepView {...content} backLabel={`#${offered[0]!.number}`} onBack={noAction} />
  ),
  name: app.name,
  tag,
  gate: { allowed: true },
  permission: { allowed: true },
  rows: carries,
  hasStage: true,
  untold: [],
  services: ["app"],
  where: [{ service: "app", line: `gets ${tag}` }],
  replaces: { kind: "release", tag: previous },
  production: {
    at: undefined,
    addresses: [{ service: "app", url: "https://deleteme.app" }],
    parts: [{ hostname: "app", version: previous }],
  },
  servicePlan: {
    hash: "a".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [{ kind: "deploy", service: "app", sha: "a".repeat(40) }],
  },
  version: {
    value: tag.slice(1),
    onChange: noAction,
    tags: [previous],
    suggestions: [],
    nextPatch: tag,
  },
  press: { kind: "idle" },
  outcome: { kind: "offered" },
  fixer: "Anya",
  now: Date.parse(now),
  onClose: noAction,
  onFix: noAction,
  onRelease: noAction,
  onReviewNew: noAction,
};
const releaseReading = {
  ...release,
  changesPending: true,
  rows: [],
  servicePlan: undefined,
  servicePlanPending: true,
};

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "step-release", label: "step-release" },
      { id: "step-release-card", label: "Review a release from its card" },
      { id: "step-release-many", label: "Twenty carried works by person" },
      { id: "step-release-going", label: "step-release-going" },
      { id: "step-release-failed", label: "step-release-failed" },
      { id: "step-release-stage-failed", label: "A carried work failed Stage" },
    ],
  },
  {
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    sheetWidth: 435,
    view: ReleaseReviewView,
    states: {
      "step-release-card": release,
      "step-release": {
        kind: "arrival",
        initial: releaseReading,
        props: {
          ...release,
          stage: {
            standing: {
              kind: "ahead",
              place: stagePlace,
              count: carries.length,
              liveTag: previous,
              first: false,
              together: true,
            },
            address: picture.href,
          },
        },
      },
      "step-release-many": {
        kind: "arrival",
        initial: releaseReading,
        props: {
          ...release,
          rows: releaseManyRows,
          stage: {
            standing: {
              kind: "ahead",
              place: stagePlace,
              count: releaseManyRows.length,
              liveTag: previous,
              first: false,
              together: true,
            },
            address: picture.href,
          },
        },
      },
      "step-release-going": {
        ...release,
        outcome: { kind: "releasing" },
        progress: {
          creation: undefined,
          deploys: [
            { service: "app", state: "live", at: undefined, endedAt: now, reason: undefined },
          ],
        },
      },
      "step-release-failed": {
        ...release,
        outcome: { kind: "failed", error: reason, services: ["app"] },
        progress: {
          creation: undefined,
          deploys: [{ service: "app", state: "failed", at: undefined, endedAt: now, reason }],
        },
      },
      "step-release-stage-failed": {
        ...release,
        stage: { standing: { kind: "failed", place: stagePlace, reason, gitProduction: false } },
        stageFix: { label: "Ask Anya to fix it", onPress: noAction },
      },
    },
  },
);

export default {
  "step-release": stateElement(flow, "step-release"),
  "step-release-card": stateElement(flow, "step-release-card"),
  "step-release-many": stateElement(flow, "step-release-many"),
  "step-release-going": stateElement(flow, "step-release-going"),
  "step-release-failed": stateElement(flow, "step-release-failed"),
  "step-release-stage-failed": stateElement(flow, "step-release-stage-failed"),
};
