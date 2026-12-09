import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { mateStateChip } from "@t3tools/client-runtime/data/mateStatus";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { EnvironmentSetupCards } from "~/components/zerops/EnvironmentSetupCards";
import { OverviewCodeRow } from "~/components/zerops/github/GithubRepoRows";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { legacyStateElement } from "~/design/mount";
import { synced, tokenRefused, weather } from "~/design/project-code.fixtures";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import { NOW } from "~/design/time.fixtures";
import { settingsMateRowReading } from "../mates/mates.logic";
import { settingsPlaceRow, type SettingsPlaceRow } from "../places/places.logic";
import { OpenOverviewWork } from "./Overview";
import { OverviewCostDoor, OverviewPeopleDoor } from "./OverviewDoors";
import { OverviewPlaces } from "./OverviewPlaces";
import type { AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";
import {
  overviewAddresses,
  overviewDevLine,
  overviewMatesLine,
  overviewNextStep,
} from "./overview.logic";

const {
  props: { groupId },
  evidence,
} = projectHomeFixtures["overview-wizzard"];

function inProject(element: ReactElement) {
  return renderToStaticMarkup(legacyStateElement(element, evidence));
}

const calm = {
  reading: false,
  readOnly: false,
  failing: false,
  canAskFixer: true,
  release: false,
  waits: [],
} as const;
const waitingTask = {
  kind: "work",
  appId: groupId,
  projectId: "mate",
  ask: { kind: "answer", since: "2026-11-25T13:00:00Z" },
  sourceKey: "t:task-1",
  card: { title: "Show forecast", conversations: [] },
} as const satisfies NeedsYouItem;
const readyChange = {
  kind: "work",
  appId: groupId,
  projectId: "mate",
  ask: { kind: "accept", since: "2026-11-25T13:02:00Z" },
  sourceKey: "c:weather:2",
  card: waitingTask.card,
} as const satisfies NeedsYouItem;

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.failing) return { kind: facts.canAskFixer ? "failing" : "none" } as const; → if (facts.failing && !facts.release) return { kind: facts.canAskFixer ? "failing" : "none" } as const;
it("SNPA1: Project Overview offers the first next step in priority order only when the viewer can act on it.", () => {
  const waits = [waitingTask, readyChange];
  expect(overviewNextStep({ ...calm, failing: true, release: true, waits }).kind).toBe("failing");
  expect(overviewNextStep({ ...calm, failing: true, canAskFixer: false, waits }).kind).toBe("none");
  expect(overviewNextStep({ ...calm, release: true, waits }).kind).toBe("release");
  expect(overviewNextStep({ ...calm, waits })).toMatchObject({ kind: "ready", item: readyChange });
  expect(overviewNextStep({ ...calm, waits: [waitingTask] })).toMatchObject({
    kind: "waiting",
    item: waitingTask,
  });
  expect(overviewNextStep({ ...calm, readOnly: true, release: true, waits }).kind).toBe("none");
  expect(overviewNextStep(calm).kind).toBe("none");
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.reading) return { kind: "reading" } as const; → if (facts.reading && facts.waits.length === 0) return { kind: "reading" } as const;
it("SNPA9: Project Overview holds its step while its reads are under way, then offers the first action with the sections.", () => {
  const facts = { ...calm, waits: [readyChange] };
  expect(overviewNextStep({ ...facts, reading: true }).kind).toBe("reading");
  expect(overviewNextStep({ ...facts, reading: true, failing: true }).kind).toBe("reading");
  expect(overviewNextStep({ ...facts, release: true }).kind).toBe("release");
  expect(overviewNextStep(facts).kind).toBe("ready");
});

const running: PlaceLine = {
  kind: "production",
  name: "Production",
  projectId: "example-production",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};
const failure = {
  kind: "deploy-failed",
  tag: "v2.4.0",
  at: "2026-11-25T13:02:00Z",
  error: "The payments service stopped during startup.",
  services: ["web"],
} as const;

function overviewPlaces(...places: SettingsPlaceRow[]) {
  return overviewPlacesWith(undefined, ...places);
}

function overviewPlacesWith(dev: string | undefined, ...places: SettingsPlaceRow[]) {
  return overviewPlacesAt([], dev, ...places);
}

function overviewPlacesAt(
  addresses: ReadonlyArray<AppAddress>,
  dev: string | undefined,
  ...places: SettingsPlaceRow[]
) {
  return inProject(
    createElement(OverviewPlaces, {
      addresses: overviewAddresses(addresses),
      dev,
      groupId,
      onOpenDraft: () => {},
      onPutLive: undefined,
      places,
      putLivePrimary: false,
      read: "known",
    }),
  );
}

// witness: apps/web/src/components/settingsNext/overview/OverviewPlaces.tsx | <Dot tone={failed ? "danger" : "warning"} /> → <Dot tone="warning" />
it("SNPA2: Overview marks a down place as failed and opens its Places row.", () => {
  const place = settingsPlaceRow(
    { ...running, dot: "down", trouble: true },
    {
      projectId: "platform-project",
      answer: { key: "platform-project", source: undefined },
      fix: { chip: { label: "prod", state: "down" }, failure, down: ["web"] },
    },
  );
  const html = overviewPlaces(place);
  expect(html).toContain(place.text);
  expect(html).toContain('data-slot="stop-glyph" data-stop="4"');
  expect(html).toContain('data-slot="dot" data-tone="danger"');
  expect(html).toContain('href="/group/wizzard/settings?tab=places&amp;place=platform-project"');
});

// witness: apps/web/src/components/settingsNext/overview/OverviewPlaces.tsx | : place.text; → : place.reason;
it("SNPA3: Overview shows a failed deploy in the words of its Places card head.", () => {
  const place = settingsPlaceRow(
    { ...running, dot: "failed", trouble: true },
    {
      projectId: "platform-project",
      fix: { chip: { label: "prod", state: "failed" }, failure, down: [] },
    },
  );
  expect(overviewPlaces(place)).toContain(place.text);
});

// witness: apps/web/src/components/settingsNext/overview/OverviewPlaces.tsx | stop={production ? 4 : 3} → stop={4}
it("SNPA4: Overview shows a deploying Stage with its Places wording and phase mark.", () => {
  const place = settingsPlaceRow(
    { ...running, kind: "stage", name: "Stage EU", dot: "releasing", words: ["building main"] },
    {
      projectId: "platform-project",
      standing: { text: "building main", tone: "busy" },
      stage: {
        id: "stage",
        name: "Stage EU",
        state: "deploying",
        source: "main",
        version: {
          name: undefined,
          branch: "main",
          sha: "9c1e2a41f6a4c5229dc0d8bdad8ce94419f6b541",
          commit: "9c1e2a4",
          label: "9c1e2a4",
          taggedBy: undefined,
        },
        served: undefined,
        addresses: [],
      },
    },
  );
  const html = overviewPlaces(place);
  expect(html).toContain(place.text);
  expect(html).toContain('data-stop="3"');
});

// witness: apps/web/src/components/settingsNext/overview/OverviewPlaces.tsx | const calmLine = production ? undefined : place.git?.branch; → const calmLine = production ? place.text : place.git?.branch;
it("SNPA5: Overview shows a running Production by its version and date alone.", () => {
  const place = settingsPlaceRow(
    {
      ...running,
      addressVersion: {
        kind: "production",
        environmentId: undefined,
        projectId: "example-production",
        label: "v2.3.9",
        line: ["Production", "v2.3.9"],
      },
    },
    { projectId: "platform-project", since: "Nov 25" },
  );
  const html = overviewPlaces(place);
  expect(html).toContain("v2.3.9");
  expect(html).toContain("Nov 25");
  expect(place.text).not.toBe("");
  expect(html).not.toContain(place.text);
});

function overviewCode(...entries: RepoListEntry[]) {
  const repos = entries.map((entry) => ({ ...entry, role: "project" as const, github: null }));
  return inProject(createElement(OverviewCodeRow, { groupId, now: NOW, repos, read: "known" }));
}

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | Number(right.problem) - Number(left.problem) → Number(left.problem) - Number(right.problem)
it("SNPA15: The Overview Code door names a repository whose sync stopped before the healthy ones.", () => {
  const html = overviewCode(weather, synced, tokenRefused);
  expect(html).toContain('data-slot="dot" data-tone="danger"');
  expect(html).toContain("harbor-api");
  expect(html.indexOf("harbor-api")).toBeLessThan(html.indexOf("weather"));
  expect(html.indexOf("harbor-api")).toBeLessThan(html.indexOf("harbor-web"));
});

// witness: apps/web/src/components/settingsNext/overview/OverviewDoors.tsx | tab="access" → tab="places"
it("SNPA12: The Overview People door counts who has access, names only who asks to read, and opens the same project's Access tab.", () => {
  const html = inProject(createElement(OverviewPeopleDoor, { groupId, people: 4, openAccess: 1 }));
  expect(html).toMatch(/^<a\b[^>]*href="\/group\/wizzard\/settings\?tab=access"/u);
  expect(html).toContain("4 with access");
  expect(html).toContain("1 ask to read");
});

// witness: apps/web/src/components/zerops/github/GithubRepoRows.tsx | search={{ tab: "code" }} → search={{ tab: "places" }}
it("SNPA14: One Overview Code row lists the repositories and opens the same project's Code tab.", () => {
  const html = overviewCode(weather, synced);
  expect(html.match(/<a\b[^>]*href="\/group\/wizzard\/settings\?tab=code"/gu)).toHaveLength(1);
  expect(html).toContain("weather");
  expect(html).toContain("harbor-web");
  expect(html).not.toMatch(/data-tone="(success|neutral)"/u);
});

// witness: apps/web/src/components/settingsNext/overview/Overview.tsx | search={{ work }} → search={{}}
it("SNPA16: An Overview step opens the named task or change sheet on its project's Board.", () => {
  for (const wait of [waitingTask, readyChange]) {
    const html = inProject(
      createElement(OpenOverviewWork, { groupId, work: wait.sourceKey, children: "Open work" }),
    );
    expect(html).toContain(
      `href="/group/wizzard/board?work=${encodeURIComponent(wait.sourceKey)}"`,
    );
  }
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.openDrafts === undefined) return mates; → if (facts.openDrafts === undefined) return undefined;
it("SNPA19: The Overview's Dev line names the project's Mates and its open Drafts, says no Draft is open only once they are read, opens Places and names no cost; breaks: Dev stays blank while its Drafts are read", () => {
  expect(overviewDevLine({ mates: undefined, openDrafts: 1 })).toBeUndefined();
  expect(overviewDevLine({ mates: 1, openDrafts: undefined })).toBe("1 Mate");
  expect(overviewDevLine({ mates: 4, openDrafts: 0 })).toBe("4 Mates · no Draft open");
  expect(overviewDevLine({ mates: 1, openDrafts: 1 })).toBe("1 Mate · 1 Draft open");
  expect(overviewDevLine({ mates: 3, openDrafts: 2 })).toBe("3 Mates · 2 Drafts open");
  const html = overviewPlacesWith("1 Mate · 1 Draft open");
  expect(html).toContain("1 Mate · 1 Draft open");
  expect(html).not.toContain("$");
  expect(html).toMatch(
    /<a\b[^>]*href="\/group\/wizzard\/settings\?tab=places"[^>]*data-overview-place="dev"|data-overview-place="dev"[^>]*href="\/group\/wizzard\/settings\?tab=places"/u,
  );
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | return mateNotice({ label: "Needs sign-in", tone: "warning", cannotWork: true }); → return mateNotice({ label: "Needs sign-in", tone: "warning" });
it("SNPA24: The Overview Mates door counts the project's Mates and names only those that cannot work, never one that waits for an answer; breaks: a Mate signed out counts as fine", () => {
  const mate = {
    name: "Amos",
    operation: undefined,
    stop: undefined,
    running: true,
    working: false,
    needsInput: false,
    signIn: UNKNOWN_MATE_SIGN_IN,
  } as const;
  const signedOut = {
    kind: "needs-sign-in",
    need: "sign-in-again",
    canSignIn: true,
    waitsOnViewer: true,
    line: "Sign in again",
  } as const;
  const mates = [
    mate,
    { ...mate, needsInput: true, waitsOnViewer: true },
    { ...mate, signIn: signedOut },
  ].map((input) => settingsMateRowReading(mateStateChip(input), "open", undefined, false));
  expect(overviewMatesLine(mates)).toEqual({ count: "3", trouble: "1 cannot work" });
  expect(overviewMatesLine(mates.slice(0, 2))).toEqual({ count: "2", trouble: undefined });
  expect(overviewMatesLine([]).count).toBe("No Mates yet");
});

// witness: apps/web/src/components/settingsNext/overview/OverviewDoors.tsx | surface="overview-cost" tab="places" → surface="overview-cost" tab="code"
it("SNPA25: The Overview Cost door says what the project cost over the last 30 days and opens Places; a cost not known says so, never $0.00", () => {
  const loaded = inProject(
    createElement(OverviewCostDoor, { groupId, line: "$12.40 last 30 days", reading: false }),
  );
  expect(loaded).toMatch(/^<a\b[^>]*href="\/group\/wizzard\/settings\?tab=places"/u);
  expect(loaded).toContain("$12.40 last 30 days");
  const unknown = inProject(
    createElement(OverviewCostDoor, { groupId, line: undefined, reading: false }),
  );
  expect(unknown).toContain("Cost is unavailable");
  expect(unknown).not.toContain("$");
});

// witness: packages/client-runtime/src/data/projections/project/projectSetup.ts | const app = hqNavigation.derive(read, orgId).structure?.apps.find(({ id }) => id === appId); → const app = hqNavigation.derive(read, orgId).structure?.apps.find(({ operation }) => operation !== undefined);
it("SNPA26: The Overview shows its own project's Stage or Production setup that failed, with its Dismiss, and never another project's; breaks: a project's Overview shows another project's setup card", () => {
  const { evidence: setup } = projectHomeFixtures["overview-setup"];
  const cards = (groupId: string) =>
    renderToStaticMarkup(
      legacyStateElement(
        createElement(EnvironmentSetupCards, { groups: [{ groupId, name: groupId }] }),
        setup,
      ),
    );
  const own = cards(groupId);
  expect(own.match(/data-zerops-creation-outcome="(\w+)"/gu)).toEqual([
    'data-zerops-creation-outcome="failed"',
  ]);
  expect(
    own.match(/<button\b[^>]*>[^<]*<\/button>/gu)?.map((press) => press.replace(/<[^>]+>/gu, "")),
  ).toEqual(["Dismiss"]);
  expect(cards("harbor")).toBe("");
});

const address = (
  host: string,
  facts: Pick<AppAddress, "place" | "kind" | "line"> & Partial<AppAddress>,
): AppAddress => ({
  key: host,
  host,
  url: `https://${host}`,
  state: "live",
  answers: "serves",
  open: true,
  tab: host,
  versionKey: undefined,
  ...facts,
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (!address.open) continue; → if (address.answers === "unknown") continue;
it("SNPA+1: The Overview lists every open address once by phase: under Dev each Mate's Drafts and its Preview as one quiet line saying what runs there, under each Stage and the Production its own open addresses, two and then n more to its Addresses page where the reader's Zerops role reads that place, else all of them; breaks: an address shows twice, under another phase or Mate, one that does not answer is offered, or n more opens a page the reader cannot read", () => {
  const ann = { projectId: "mate-ann", name: "Ann" };
  const bo = { projectId: "mate-bo", name: "Bo" };
  const draft = address("ann-draft.zerops.app", {
    place: "draft",
    kind: "draft",
    mate: ann,
    change: { repo: "weather", number: 21 },
    line: ["In progress", "Contact page", "#21", "temporary"],
  });
  const run = address("bo-run.zerops.app", {
    place: "draft",
    kind: "running",
    mate: bo,
    line: ["Running", "v2 Contact page"],
  });
  const preview = address("ann-stage.zerops.app", {
    place: "preview",
    kind: "preview",
    mate: ann,
    line: ["In review", "Contact page", "version 2", "accepted 3 h ago"],
  });
  const stopped = address("ann-old.zerops.app", {
    place: "draft",
    kind: "draft",
    mate: ann,
    answers: "stopped",
    open: false,
    line: ["In progress", "Old page", "#3"],
  });
  const production = ["shop.example", "www.shop.example", "prod.zerops.app"].map((host) =>
    address(host, {
      place: "production",
      kind: "production",
      projectId: "wizzard-production",
      line: ["Live"],
    }),
  );
  const addresses = [draft, stopped, preview, run, ...production];
  const phased = overviewAddresses(addresses);
  expect(
    phased.mates.map(({ name, drafts, previews }) => [
      name,
      drafts.map(({ host }) => host),
      previews.map(({ host }) => host),
    ]),
  ).toEqual([
    ["Ann", ["ann-draft.zerops.app"], ["ann-stage.zerops.app"]],
    ["Bo", ["bo-run.zerops.app"], []],
  ]);
  expect(
    phased.of({ kind: "production", projectId: "wizzard-production" }).map(({ host }) => host),
  ).toEqual(["shop.example", "www.shop.example", "prod.zerops.app"]);
  expect(phased.of({ kind: "stage", projectId: "wizzard-production" })).toEqual([]);

  // The fixture's reader reads the Production's project (`wizzard-production`).
  const place = settingsPlaceRow(
    { ...running, projectId: "wizzard-production" },
    { projectId: "wizzard-production", answer: { key: "wizzard-production", source: undefined } },
  );
  const html = overviewPlacesAt(addresses, "2 Mates · 1 Draft open", place);
  const count = (text: string) => html.split(text).length - 1;
  expect(count('data-overview-address="draft"')).toBe(2);
  expect(count('data-overview-address="preview"')).toBe(1);
  expect(count('data-overview-address="production"')).toBe(2);
  expect(html).toContain("Contact page");
  expect(html).toContain("Preview · Contact page · version 2 · accepted 3 h ago");
  expect(html).toContain("1 more");
  expect(html).not.toContain("ann-old.zerops.app");
  expect(html).not.toContain("prod.zerops.app");
  expect(html.indexOf('data-overview-mate="Ann"')).toBeLessThan(html.indexOf("shop.example"));

  // A Production whose project the reader's role does not read: its Addresses page would not
  // open, so all its addresses are listed and no n more is offered.
  const unread = ["shop.example", "www.shop.example", "prod.zerops.app"].map((host) =>
    address(host, { place: "production", kind: "production", projectId: "unread", line: ["Live"] }),
  );
  const hidden = overviewPlacesAt(
    unread,
    undefined,
    settingsPlaceRow(
      { ...running, projectId: "unread" },
      { projectId: "unread", answer: { key: "unread", source: undefined } },
    ),
  );
  expect(hidden.split('data-overview-address="production"').length - 1).toBe(3);
  expect(hidden).not.toContain("more");
});
