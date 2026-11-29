import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { standingLiterals as L } from "@t3tools/client-runtime/zerops/standingLiterals";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import sites from "../../design/sites.flow.tsx";
import { stateElement } from "../../design/mount.tsx";
import { applicationSetupOf, mateLinks, projectSitesStatus } from "./SidebarProjectSites.logic.ts";

const AT = "2026-11-23T10:00:00.000Z";
const operation = (kind: string, more: Partial<HqOperation> = {}): HqOperation => ({
  id: "op-1",
  kind,
  phase: "accepted",
  at: AT,
  acceptedAt: AT,
  ...more,
});
const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" };

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | return standing === "going" || standing === "waiting"; → return standing === "going";
it("MN26: A project's menu row says Setting up while HQ's frame shows its application adding a stage or a production or setting up a deploy key, open or waiting on its maker, and says nothing of it once it failed, of Put it live, or of none; breaks: a second device's menu shows no stage being added", () => {
  const cases: ReadonlyArray<readonly [HqOperation | undefined, string | undefined]> = [
    [operation("environment"), "An environment is being set up"],
    [
      operation("environment", { failure: lapsed, continueBy: "u-1" }),
      "An environment is being set up",
    ],
    [operation("deploy_key", { phase: "key_requested" }), "Its deploy key is being set up"],
    [operation("environment", { failure: { ...lapsed, code: "projectLimitReached" } }), undefined],
    [operation("put_live"), undefined],
    [operation("app_deletion"), undefined],
    [undefined, undefined],
  ];
  for (const [shown, sentence] of cases) {
    const status = projectSitesStatus({
      prodChip: undefined,
      stageChip: undefined,
      line: undefined,
      landing: undefined,
      setup: applicationSetupOf(shown),
    });
    expect(status?.sentence, JSON.stringify(shown)).toBe(sentence);
    if (sentence !== undefined) expect(status?.word).toBe("Setting up");
  }
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (part.pooled && !preview && !draft) continue; → if (part.pooled && !preview && !draft && entry.url === undefined) continue;
it("MN114: Sites keeps a pool workspace address only for a Draft HQ shows; breaks: an unrelated pool address appears in the site's list.", () => {
  const mate = {
    projectId: "mate",
    name: "Mate",
    owner: undefined,
    routes: [
      { service: "webstage", url: "https://stage.example", host: "stage.example", port: 443 },
    ],
    hostnames: ["webpool", "webstage"],
    controlPlane: undefined,
    pools: ["webpool"],
    poolPairs: [{ pool: "webpool", stages: [{ hostname: "webstage" }] }],
    leases: [
      {
        alias: "webpool-1",
        pool: "webpool",
        state: "held",
        devServers: [{ name: "web", status: "running", url: "https://slot.example", readAt: AT }],
      },
    ],
  };
  expect(mateLinks(mate)?.services.map((row) => [row.service, row.url])).toEqual([
    ["webstage", "https://stage.example"],
  ]);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | (service) => (!input.answering || service.url !== undefined) && unseen(service), → (service) => (!input.answering || (service.url !== undefined && service.draft !== true)) && unseen(service),
it("MN189: Both application Sites doors list and count the same Preview, open Draft and shared environment addresses; breaks: an open Draft's address is missing from All sites.", () => {
  const markup = renderToStaticMarkup(stateElement(sites, "all-sites-with-drafts"));
  const rows = [
    ...markup.matchAll(
      /<a\b[^>]*data-zerops-surface="sidebar-project-sites-link"[^>]*>(.*?)<\/a>/gsu,
    ),
  ];
  for (const host of [
    "appstage.sprig.example",
    "draft-8.sprig.example",
    "draft-9.sprig.example",
    "draft-10.sprig.example",
    "stage.sprig.example",
  ]) {
    const row = rows.find(([html]) => html.includes(`href="https://${host}"`));
    expect(row?.[1]).toContain(host);
  }
  expect(rows).toHaveLength(5);
  const heading = markup.match(/<header\b[^>]*data-slot="section-header"[^>]*>.*?<\/header>/su);
  expect(heading?.[0]).toMatch(/>5\b/u);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | ...(preview ? { yourApp: true as const } : {}), → ...(!preview ? { yourApp: true as const } : {}),
it("MN135: Of a Mate's part, Sites takes its stage for Your app and never its dev; breaks: Sites names the app by its stage container, or calls the dev service Your app", () => {
  const mate = {
    projectId: "mate",
    name: "Abel",
    owner: undefined,
    routes: [
      { service: "appdev", url: "https://dev.example", host: "dev.example", port: 443 },
      { service: "appstage", url: "https://stage.example", host: "stage.example", port: 443 },
    ],
    hostnames: ["appdev", "appstage"],
    controlPlane: undefined,
    pools: [],
    poolPairs: [],
    leases: [],
  };
  expect(mateLinks(mate)?.services.map((row) => [row.service, row.yourApp === true])).toEqual([
    ["appdev", false],
    ["appstage", true],
  ]);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | part: stage.service → part: part.devService
it("MN185: Sites shows the HQ version of each Preview on its own stage only; breaks: a stage's version is lost when its workspace and stage have different names.", () => {
  const sites = mateLinks({
    projectId: "mate",
    name: "Mate",
    owner: undefined,
    routes: [
      { service: "apistage", url: "https://api.example", host: "api.example", port: 443 },
      { service: "webstage", url: "https://web.example", host: "web.example", port: 443 },
    ],
    hostnames: ["apipool", "apistage", "webpool", "webstage"],
    controlPlane: undefined,
    pools: ["apipool", "webpool"],
    poolPairs: [
      { pool: "apipool", stages: [{ hostname: "apistage" }] },
      { pool: "webpool", stages: [{ hostname: "webstage" }] },
    ],
    leases: [],
    yourApp: {
      preview: [
        { ...L.previewVersion, part: "webstage" },
        { ...L.previewUnpassed, part: "apistage" },
      ],
      changes: [],
      history: undefined,
    },
  });
  expect(
    sites?.services.map(({ service, yourApp, has }) => [service, yourApp, has?.version]),
  ).toEqual([
    ["apistage", true, undefined],
    ["webstage", true, L.previewVersion.version],
  ]);
});
