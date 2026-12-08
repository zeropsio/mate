import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { readUsagePagePreferences } from "~/components/usage/usagePagePreferences";
import { OverviewCodeRow } from "~/components/zerops/github/GithubRepoRows";
import { OverviewMateRows, OverviewPlaces } from "~/components/zerops/project/ProjectPageBody";
import { FRESH, type Item } from "~/components/zerops/projects/flowTestFixtures";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { OverviewAccessView } from "~/components/zerops/projects/ProjectPeople";
import { ProjectSpendRowView } from "~/components/zerops/projects/ProjectSpend";
import { MateCard } from "~/components/zerops/system/MateCard";
import { legacyStateElement } from "~/design/mount";
import { synced, tokenRefused, weather } from "~/design/project-code.fixtures";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import { NOW } from "~/design/time.fixtures";
import { validateUsageSearch } from "~/routes/-usageSearch";
import { settingsPlaceRow, type SettingsPlaceRow } from "../places/places.logic";
import { OpenOverviewWork } from "./Overview";
import { mateCardAddresses, overviewDevLine, overviewNextStep } from "./overview.logic";

const {
  props: { groupId },
  evidence,
} = projectHomeFixtures["overview-wizzard"];

function inProject(element: ReactElement) {
  return renderToStaticMarkup(legacyStateElement(element, evidence));
}

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | const press = <Link {...mateSettingsLocation(entry.group.groupId, key)} />; → const press = <Link {...mateSettingsLocation(entry.group.groupId, projectId ?? key)} />;
it("SNPA11: A Settings Overview Mate card opens that Mate's detail using its key.", () => {
  const html = inProject(
    createElement(OverviewMateRows<Item>, {
      entry: FRESH,
      keys: [{ key: "uma-birth", projectId: "uma-dev" }],
      listed: true,
      props: {
        renderMate: (_item, options) =>
          options.layout === "page-card"
            ? createElement(MateCard, { name: "Uma", face: null, press: options.press })
            : null,
      },
    }),
  );
  expect(html).toMatch(/<a\b[^>]*href="\/group\/bbb\/settings\?tab=mates&amp;mate=uma-birth"/u);
});

const calm = {
  reading: false,
  readOnly: false,
  failing: false,
  canAskFixer: true,
  release: false,
  waits: [],
} as const;
const waitingTask = {
  kind: "board",
  appId: groupId,
  projectId: "mate",
  need: "answer",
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
  return overviewPlacesWith({}, ...places);
}

function overviewPlacesWith(
  facts: Partial<Pick<Parameters<typeof OverviewPlaces>[0], "dev" | "spend">>,
  ...places: SettingsPlaceRow[]
) {
  return inProject(
    createElement(OverviewPlaces, {
      dev: facts.dev,
      groupId,
      onPutLive: undefined,
      places,
      putLivePrimary: false,
      read: "known",
      spend: facts.spend,
    }),
  );
}

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | <Dot tone={failed ? "danger" : "warning"} /> → <Dot tone="warning" />
it("SNPA2: Overview marks a down place as failed and opens its Places row.", () => {
  const place = settingsPlaceRow(
    { ...running, dot: "down", trouble: true },
    {
      projectId: "platform-project",
      fix: { chip: { label: "prod", state: "down" }, failure, down: ["web"] },
    },
  );
  const html = overviewPlaces(place);
  expect(html).toContain(place.text);
  expect(html).toContain('data-slot="stop-glyph" data-stop="4"');
  expect(html).toContain('data-slot="dot" data-tone="danger"');
  expect(html).toContain('href="/group/wizzard/settings?tab=places&amp;place=platform-project"');
});

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | : place.text; → : place.reason;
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

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | stop={production ? 4 : 3} → stop={4}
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
        addresses: [],
      },
    },
  );
  const html = overviewPlaces(place);
  expect(html).toContain(place.text);
  expect(html).toContain('data-stop="3"');
});

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | ? place.brought → ? place.text
it("SNPA5: Overview names what a running Production brought beside its version and date.", () => {
  const html = overviewPlaces(
    settingsPlaceRow(running, {
      projectId: "platform-project",
      version: "v2.3.9",
      since: "Nov 25",
      brought: "Brought the team page · the handbook",
    }),
  );
  expect(html).toContain("v2.3.9");
  expect(html).toContain("Nov 25");
  expect(html).toContain("Brought the team page · the handbook");
  expect(html).not.toContain("Running");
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

// witness: apps/web/src/components/zerops/projects/ProjectPeople.tsx | <Link params={{ groupId }} search={{ tab: "access" }} to="/group/$groupId/settings" /> → <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
it("SNPA12: The Overview Access row opens the same project's Access tab.", () => {
  const html = inProject(createElement(OverviewAccessView, { groupId, people: [], openAccess: 0 }));
  expect(html).toMatch(/^<a\b[^>]*href="\/group\/wizzard\/settings\?tab=access"/u);
});

// witness: apps/web/src/components/zerops/projects/ProjectSpend.tsx | <Link search={{ app: appId }} to="/usage" /> → <Link to="/usage" />
it("SNPA13: The Overview Usage link opens Usage scoped to the current project even when Limits is the saved view.", () => {
  expect(
    inProject(createElement(ProjectSpendRowView, { appId: groupId, state: { kind: "loading" } })),
  ).toContain('href="/usage?app=wizzard"');
  const search = validateUsageSearch({ app: groupId });
  expect(search).toEqual({ app: groupId });
  expect(readUsagePagePreferences(search.app).metric).toBe("cost");
  expect(readUsagePagePreferences().metric).toBe("limits");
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

type Address = Parameters<typeof mateCardAddresses>[0][number];
type Site = NonNullable<Parameters<typeof mateCardAddresses>[1]>["sites"][number];
const address = (kind: string, answers: string, host: string, extra: object = {}) =>
  ({
    kind,
    place: kind,
    answers,
    host,
    url: `https://${host}`,
    mate: { projectId: "amos", name: "Amos" },
    ...extra,
  }) as unknown as Address;
const draftSite = (number: number, host: string) =>
  ({
    kind: "draft",
    key: host,
    service: "appdev",
    url: `https://${host}`,
    change: { repo: "weather", number },
  }) as unknown as Site;
const preview = address("preview", "serves", "appstage.example", { part: "appstage" });

type OpenDraft = NonNullable<
  NonNullable<Parameters<typeof mateCardAddresses>[1]>["drafts"]
>[number];
const open = (number: number, repo = "weather") => ({ repo, number }) as unknown as OpenDraft;

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | host: address?.host ?? (site?.url === undefined ? undefined : new URL(site.url).hostname), → host: address?.host,
it("SNPA20: A Settings Overview Mate card lists each open Draft once, opening its site only while it answers, naming one that does not answer, one with no address, and the repository where its Drafts span several.", () => {
  const answering = address("draft", "serves", "draft-12.example", {
    change: { repo: "weather", number: 12 },
  });
  const sites = [draftSite(12, "draft-12.example"), draftSite(14, "draft-14.example")];
  const lines = mateCardAddresses(
    [answering, preview],
    { routesRead: true, sites, drafts: [open(12), open(14), open(15)] },
    "amos",
  );
  const draft = { place: "draft", repo: "weather", repoShown: undefined };
  expect(lines?.drafts).toEqual([
    { ...draft, number: 12, host: "draft-12.example", href: "https://draft-12.example" },
    { ...draft, number: 14, host: "draft-14.example", href: undefined },
    { ...draft, number: 15, host: undefined, href: undefined },
  ]);
  const twoRepos = mateCardAddresses(
    [],
    { routesRead: true, sites: [], drafts: [open(1), open(1, "api")] },
    "amos",
  );
  expect(twoRepos?.drafts.map(({ repo, number, repoShown }) => [repo, number, repoShown])).toEqual([
    ["weather", 1, "weather"],
    ["api", 1, "api"],
  ]);
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (read === undefined || !read.routesRead || read.drafts === undefined) return undefined; → if (read === undefined || !read.routesRead || read.drafts === undefined || read.sites.length === 0) return undefined;
it("SNPA21: A Settings Overview Mate card says no Draft is open only when the Mate has none, keeps its Preview, and claims neither while its routes or its Drafts are unread.", () => {
  const lines = mateCardAddresses([preview], { routesRead: true, sites: [], drafts: [] }, "amos");
  expect(lines?.drafts).toEqual([]);
  expect(lines?.previews.map(({ host }) => host)).toEqual(["appstage.example"]);
  // An open Draft whose site is not known yet (its copies unread) is still open.
  expect(
    mateCardAddresses([preview], { routesRead: true, sites: [], drafts: [open(2)] }, "amos")
      ?.drafts,
  ).toEqual([
    {
      place: "draft",
      repo: "weather",
      number: 2,
      repoShown: undefined,
      host: undefined,
      href: undefined,
    },
  ]);
  expect(
    mateCardAddresses([preview], { routesRead: false, sites: [], drafts: [] }, "amos"),
  ).toBeUndefined();
  expect(
    mateCardAddresses([preview], { routesRead: true, sites: [], drafts: undefined }, "amos"),
  ).toBeUndefined();
  expect(mateCardAddresses([preview], undefined, "amos")).toBeUndefined();
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | href: shown !== undefined && offered(shown) ? shown.url : undefined, → href: shown?.url,
it("SNPA22: A Settings Overview Mate card opens each Preview part's first address while it answers and names a stopped one without opening it.", () => {
  const stopped = address("preview", "stopped", "apistage.example", { part: "apistage" });
  const second = address("preview", "serves", "apistage-2.example", { part: "apistage" });
  const lines = mateCardAddresses(
    [preview, stopped, second],
    { routesRead: true, sites: [], drafts: [] },
    "amos",
  );
  expect(lines?.previews).toEqual([
    {
      place: "preview",
      part: "appstage",
      host: "appstage.example",
      href: "https://appstage.example",
      answers: "serves",
    },
    {
      place: "preview",
      part: "apistage",
      host: "apistage.example",
      href: undefined,
      answers: "stopped",
    },
  ]);
});

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | placeBands(places, false).map((band) => → [{ kind: "dev" as const }, ...places.map((row) => ({ kind: "place" as const, row }))].map((band) =>
it("SNPA18: Overview lists its places in the order work moves through them: Dev, then each Stage, then Production; breaks: Production stands above the Stage that feeds it", () => {
  const production = settingsPlaceRow(running, {
    projectId: "production-project",
    version: "v2.3.9",
  });
  const stage = settingsPlaceRow(
    { ...running, kind: "stage", name: "Stage EU" },
    { projectId: "stage-project" },
  );
  const html = overviewPlacesWith({ dev: "1 Mate" }, production, stage);
  const dev = html.indexOf('data-overview-place="dev"');
  expect(dev).toBeGreaterThan(-1);
  expect(dev).toBeLessThan(html.indexOf("Stage EU"));
  expect(html.indexOf("Stage EU")).toBeLessThan(html.indexOf("v2.3.9"));
});

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | <OverviewDevRow groupId={groupId} key="dev" line={dev} usd={spend?.devUsd} /> → <OverviewDevRow groupId={groupId} key="dev" line={dev} usd={spend?.devUsd ?? 0} />
it("SNPA19: The Overview's Dev row names the project's Mates and its open Drafts, says what Dev cost over the last 30 days and opens Places; a cost not known stands absent, never as zero; breaks: a viewer without billing reads $0.00 for Dev", () => {
  expect(overviewDevLine({ mates: undefined, openDrafts: 1 })).toBeUndefined();
  expect(overviewDevLine({ mates: 1, openDrafts: undefined })).toBe("1 Mate");
  expect(overviewDevLine({ mates: 4, openDrafts: 0 })).toBe("4 Mates");
  expect(overviewDevLine({ mates: 1, openDrafts: 1 })).toBe("1 Mate · 1 Draft open");
  expect(overviewDevLine({ mates: 3, openDrafts: 2 })).toBe("3 Mates · 2 Drafts open");
  const dev = "1 Mate · 1 Draft open";
  const spent = overviewPlacesWith({ dev, spend: { devUsd: 6.69, byProject: {}, byMate: {} } });
  expect(spent).toContain(dev);
  expect(spent).toContain("$6.69");
  expect(spent).toMatch(
    /<a\b[^>]*href="\/group\/wizzard\/settings\?tab=places"[^>]*data-overview-place="dev"|data-overview-place="dev"[^>]*href="\/group\/wizzard\/settings\?tab=places"/u,
  );
  const unknown = overviewPlacesWith({ dev });
  expect(unknown).toContain(dev);
  expect(unknown).not.toContain("$");
});

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (site.kind === "preview" && site.url === undefined && !previews.has(site.service)) → if (site.kind === "preview" && site.url !== undefined && !previews.has(site.service))
it("SNPA23: A Settings Overview Mate card names a Preview whose service has no public route as its Preview with no address, not as no Preview yet.", () => {
  const routeless = {
    kind: "preview",
    key: "preview:appstage",
    service: "appstage",
    url: undefined,
  } as unknown as Site;
  const lines = mateCardAddresses([], { routesRead: true, sites: [routeless], drafts: [] }, "amos");
  expect(lines?.previews).toEqual([
    { place: "preview", part: undefined, host: undefined, href: undefined, answers: undefined },
  ]);
});
