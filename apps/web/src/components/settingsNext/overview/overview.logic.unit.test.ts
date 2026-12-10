import type { AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";
import type { RepositoryReading } from "@t3tools/client-runtime/data/projections/project";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { repoState } from "@t3tools/client-runtime/zerops/repoState";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { readUsagePagePreferences } from "~/components/usage/usagePagePreferences";
import { OverviewRepoRows } from "~/components/zerops/github/GithubRepoRows";
import { OverviewMateRows } from "~/components/zerops/project/ProjectPageBody";
import { FRESH, type Item } from "~/components/zerops/projects/flowTestFixtures";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { OverviewAccessView } from "~/components/zerops/projects/ProjectPeople";
import { legacyStateElement } from "~/design/mount";
import { synced, tokenRefused, weather } from "~/design/project-code.fixtures";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import { NOW } from "~/design/time.fixtures";
import { validateUsageSearch } from "~/routes/-usageSearch";
import { codeRepoLine } from "../code/code.logic";
import { settingsPlaceRow } from "../places/places.logic";
import { Overview } from "./Overview";
import { overviewNextStep, overviewPlaceLine } from "./overview.logic";

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | const press = <Link {...mateSettingsLocation(entry.group.groupId, key)} />; → const press = <Link {...mateSettingsLocation(entry.group.groupId, projectId ?? key)} />;
it("SNPA11: A Settings Overview Mate card opens that Mate's detail using its key.", () => {
  const html = renderToStaticMarkup(
    legacyStateElement(
      createElement(OverviewMateRows<Item>, {
        entry: FRESH,
        keys: [{ key: "uma-birth", projectId: "uma-dev" }],
        listed: true,
        props: {
          renderMate: (_item, options) => (options.layout === "page-card" ? options.press : null),
        },
      }),
      { viewer: { user: null, activeOrganization: null } },
    ),
  );
  expect(html).toContain('href="/group/bbb/settings?tab=mates&amp;mate=uma-birth"');
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.failing) return viewer.canAskFixer ? "failing" : "none"; → if (facts.failing && !facts.releaseWaiting) return viewer.canAskFixer ? "failing" : "none";
it("SNPA1: Project Overview offers the first next step in priority order only when the viewer can act on it.", () => {
  const calm = {
    failing: false,
    releaseWaiting: false,
    changeReady: false,
    boardWaiting: 0,
    mateCount: 1,
    notLive: false,
  };
  const owner = {
    readOnly: false,
    canAskFixer: true,
    addMate: { kind: "offered" },
    canPutLive: true,
  } as const;
  const failing = { ...calm, failing: true, releaseWaiting: true, mateCount: 0 };
  const fresh = { ...calm, mateCount: 0, notLive: true };
  const cases = [
    [failing, owner, "failing"],
    [{ ...calm, releaseWaiting: true, changeReady: true }, owner, "release"],
    [{ ...calm, changeReady: true, boardWaiting: 3 }, owner, "ready"],
    [{ ...calm, boardWaiting: 2, mateCount: 0 }, owner, "board"],
    [fresh, owner, "add"],
    [{ ...calm, notLive: true }, owner, "not-live"],
    [calm, owner, "none"],
    [failing, { ...owner, readOnly: true }, "none"],
    [failing, { ...owner, canAskFixer: false }, "none"],
    [fresh, { ...owner, addMate: { kind: "off", why: "Ask an Admin" } }, "none"],
    [{ ...fresh, mateCount: undefined, notLive: false }, owner, "none"],
  ] as const;
  for (const [facts, viewer, step] of cases) {
    expect(overviewNextStep(facts, viewer)).toBe(step);
  }
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.releaseWaiting === undefined) return "reading"; → if (facts.releaseWaiting === undefined && facts.boardWaiting > 0) return "reading";
it("SNPA9: Project Overview offers no step below the release while HQ's release read is under way, so the step it shows is not replaced as the reads land.", () => {
  const owner = {
    readOnly: false,
    canAskFixer: true,
    addMate: { kind: "offered" },
    canPutLive: true,
  } as const;
  const reading = {
    failing: false,
    releaseWaiting: undefined,
    changeReady: true,
    boardWaiting: 0,
    mateCount: 1,
    notLive: false,
  };
  expect({
    reading: overviewNextStep(reading, owner),
    failing: overviewNextStep({ ...reading, failing: true }, owner),
    answered: overviewNextStep({ ...reading, releaseWaiting: false }, owner),
  }).toEqual({ reading: "reading", failing: "failing", answered: "ready" });
});

const address: AppAddress = {
  key: "web",
  host: "shop.example.test",
  url: "https://shop.example.test",
  place: "production",
  kind: "production",
  answers: "serves",
  tab: "web",
  line: [],
  versionKey: undefined,
  state: "live",
  open: true,
};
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
  error: undefined,
  services: ["web"],
} as const;

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | address: place.addresses[0] → address: place.state === "failing" ? undefined : place.addresses[0]
it("SNPA2: Overview shows a down place in the words and tone of its Places card head and keeps its first address.", () => {
  const place = settingsPlaceRow(
    { ...running, dot: "down", trouble: true, addresses: [address] },
    {
      projectId: "platform-project",
      fix: { chip: { label: "prod", state: "down" }, failure, down: ["web"] },
    },
  );
  expect(overviewPlaceLine(place, 4)).toEqual({
    text: place.text,
    tone: "danger",
    address,
    addressRead: false,
    more: 3,
  });
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | text: place.text → text: place.reason ?? place.text
it("SNPA3: Overview shows a failed deploy in the words and tone of its Places card head.", () => {
  const place = settingsPlaceRow(
    { ...running, dot: "failed", trouble: true },
    {
      projectId: "platform-project",
      fix: {
        chip: { label: "prod", state: "failed" },
        failure: { ...failure, error: "The payments service stopped during startup." },
        down: [],
      },
    },
  );
  expect(overviewPlaceLine(place, undefined)).toMatchObject({ text: place.text, tone: "danger" });
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | tone: place.tone → tone: place.tone === "warning" ? "info" : place.tone
it("SNPA4: Overview shows a deploying place in the words and tone of its Places card head.", () => {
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
        addresses: [],
        served: undefined,
      },
    },
  );
  expect(overviewPlaceLine(place, undefined)).toMatchObject({ text: place.text, tone: "warning" });
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | text: place.text → text: place.state === "running" ? (place.version ?? place.text) : place.text
it("SNPA5: Overview shows a running place in the words and tone of its Places card head.", () => {
  const place = settingsPlaceRow(running, { projectId: "platform-project", version: "v2.3.9" });
  expect(overviewPlaceLine(place, undefined)).toMatchObject({ text: place.text, tone: "success" });
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | addressRead: place.addresses.length === 0 && addressCount === undefined, → addressRead: addressCount === undefined,
it("SNPA10: Overview holds a place's address line while its addresses are read, and holds none once they are read or for a place that already shows one.", () => {
  const bare = settingsPlaceRow(running, { projectId: "platform-project" });
  const served = settingsPlaceRow(
    { ...running, addresses: [address] },
    {
      projectId: "platform-project",
    },
  );
  expect({
    reading: overviewPlaceLine(bare, undefined).addressRead,
    none: overviewPlaceLine(bare, 0).addressRead,
    shown: overviewPlaceLine(served, undefined).addressRead,
  }).toEqual({ reading: true, none: false, shown: false });
});

const {
  props: { groupId },
  evidence,
} = projectHomeFixtures["overview-wizzard"];
const repoContext = { apps: null, orgName: undefined, now: NOW };

function repoOnOverview(repo: RepoListEntry) {
  const entry: RepositoryReading = { ...repo, github: null };
  const html = renderToStaticMarkup(
    legacyStateElement(
      createElement(OverviewRepoRows, { ...repoContext, groupId, repos: [entry], read: "known" }),
      evidence,
    ),
  );
  const answer = codeRepoLine(repoState(entry, repoContext));
  expect(html).toContain(answer.text);
  return html;
}

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | quiet: "neutral" → quiet: "warning"
it("SNPA6: Overview shows a repository kept in Mate with the Code row's words and dot.", () => {
  expect(repoOnOverview(weather)).toContain('data-tone="neutral"');
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | ok: "success" → ok: "neutral"
it("SNPA7: Overview shows an in-sync repository with the Code row's words and dot.", () => {
  expect(repoOnOverview(synced)).toContain('data-tone="success"');
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | bad: "danger" → bad: "warning"
it("SNPA8: Overview shows a refused repository with the Code row's words and dot.", () => {
  expect(repoOnOverview(tokenRefused)).toContain('data-tone="danger"');
});

// witness: apps/web/src/components/zerops/projects/ProjectPeople.tsx | <Link params={{ groupId }} search={{ tab: "access" }} to="/group/$groupId/settings" /> → <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
it("SNPA12: The Overview Access card body opens the same project's Access tab.", () => {
  const html = renderToStaticMarkup(
    legacyStateElement(
      createElement(OverviewAccessView, { groupId, people: [], merging: undefined }),
      evidence,
    ),
  );
  expect(html).toMatch(/^<a\b[^>]*href="\/group\/wizzard\/settings\?tab=access"/u);
});

// witness: apps/web/src/components/settingsNext/overview/Overview.tsx | <SectionLink render={<Link search={{ app: groupId }} to="/usage" />}> → <SectionLink render={<Link to="/usage" />}>
it("SNPA13: The Overview Usage link opens Usage scoped to the current project even when Limits is the saved view.", () => {
  const html = renderToStaticMarkup(
    legacyStateElement(
      createElement(Overview, {
        groupId,
        step: undefined,
        places: null,
        mates: null,
        mateCount: undefined,
        access: null,
        accessEditable: true,
        spend: null,
        code: null,
      }),
      evidence,
    ),
  );
  expect(html).toContain('href="/usage?app=wizzard"');
  const search = validateUsageSearch({ app: groupId });
  expect(search).toEqual({ app: groupId });
  expect(readUsagePagePreferences(search.app).metric).toBe("cost");
  expect(readUsagePagePreferences().metric).toBe("limits");
});

// witness: apps/web/src/components/zerops/github/GithubRepoRows.tsx | search={{ tab: "code" }} → search={{ tab: "places" }}
it("SNPA14: Each Overview repository row opens the same project's Code tab.", () => {
  const html = renderToStaticMarkup(
    legacyStateElement(
      createElement(OverviewRepoRows, {
        ...repoContext,
        groupId,
        repos: [
          { ...weather, github: null },
          { ...synced, name: "forecast", github: null },
        ],
        read: "known",
      }),
      evidence,
    ),
  );
  expect(html.match(/<li><a\b[^>]*href="\/group\/wizzard\/settings\?tab=code"/gu)).toHaveLength(2);
});
