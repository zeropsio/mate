import type {
  PlaceAddress,
  PlaceChange,
  ProductionFacts,
  ProjectPlacesInput,
  StageFacts,
  WorkPlaceFacts,
} from "@t3tools/client-runtime/zerops/work/projectPlaces";

import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import {
  ProjectPlacesPanel,
  type ProjectPlacesPanelProps,
  type ProjectPlacesPopup,
} from "~/components/zerops/ProjectPlacesPanel";
import type { ComponentProps } from "react";
import type { BoardFace } from "~/zerops/useBoardTasks";

const lark = { projectId: "lark", name: "Lark" };
const moss = { projectId: "moss", name: "Moss" };
const wren = { projectId: "wren", name: "Wren" };

const faces: ReadonlyMap<string, BoardFace> = new Map([
  ["lark", { name: "Lark", tint: "violet", shape: "squircle" }],
  ["moss", { name: "Moss", tint: "rose", shape: "flower" }],
  ["wren", { name: "Wren", tint: "slate", shape: "squircle" }],
]);

const at = (service: string, host: string, over: Partial<PlaceAddress> = {}): PlaceAddress => ({
  key: `${service}:${host}`,
  url: `https://${host}`,
  host,
  service,
  ownDomain: !host.endsWith(".zerops.app"),
  up: "answers",
  ...over,
});

const shop = at("storefront", "plantshop.example");
/** Production's addresses, own domains first; `down` names the one that does not answer. */
const many = (down?: string): ReadonlyArray<PlaceAddress> =>
  [
    shop,
    at("storefront", "www.plantshop.example"),
    at("admin", "admin-1a2b.prg1.zerops.app"),
    at("api", "api-1a2b.prg1.zerops.app"),
    at("media", "media-1a2b.prg1.zerops.app"),
  ].map((address) =>
    address.host === down || address.service === down ? { ...address, up: "down" } : address,
  );
const stage4 = ["storefront", "admin", "api", "media"].map((service) =>
  at(service, `${service}-stage.prg1.zerops.app`),
);

const change = (key: string, title: string, by: PlaceChange["by"]): PlaceChange => ({
  key,
  title,
  by,
});
const hours = change("hours", "Show opening hours", { kind: "mate", ...lark });
const finder = change("finder", "Find a plant by its light", { kind: "mate", ...lark });
const goOut: ReadonlyArray<PlaceChange> = [
  change("wrap", "Offer gift wrapping at checkout", { kind: "mate", ...lark }),
  change("news", "Move the newsletter sign-up to the footer", { kind: "mate", ...moss }),
  change("photos", "Serve plant photos in smaller sizes", { kind: "git", name: "Rhea" }),
];

const production = (over: Partial<ProductionFacts> = {}): ProductionFacts => ({
  projectId: "prod",
  up: "answers",
  serves: "v0.4.1",
  rollBackTo: "v0.4.0",
  addresses: [shop],
  carried: [hours],
  ...over,
});
const stage = (over: Partial<StageFacts> = {}): StageFacts => ({
  key: "stage",
  name: "Stage",
  main: true,
  projectId: "stage",
  up: "answers",
  runs: "v0.4.1",
  addresses: [at("storefront", "storefront-stage.prg1.zerops.app")],
  ...over,
});
const work = (
  key: string,
  number: number | undefined,
  title: string,
  over: Partial<WorkPlaceFacts> = {},
): WorkPlaceFacts => ({
  key,
  stop: 1,
  own: true,
  mate: lark,
  number,
  title,
  up: "answers",
  service: "appdev",
  addresses: [at("storefront", `${key}.prg1.zerops.app`)],
  ...over,
});

const tips = work("tips", 9, "Show care tips on each plant", { stop: 2 });
const sort = work("sort", 13, "Sort the plant list by price");
const wrapping = work("wrapping", undefined, "Offer gift wrapping at checkout", { addresses: [] });
const others: ReadonlyArray<WorkPlaceFacts> = [
  work("cart", 15, "Remember the cart between visits", { own: false, mate: moss }),
  work("stock", 8, "Show stock on plant pages", { own: false, mate: wren, stop: 2 }),
  work("bundle", 16, "Bundle a pot with each plant", { own: false, mate: wren }),
];

/** The busy day: Live with its domain, Merged with the next release, Lark's #9 and #13. */
const day = (over: Partial<ProjectPlacesInput> = {}): ProjectPlacesInput => ({
  production: production(),
  stages: [stage()],
  release: { tag: "v0.4.2", count: 1 },
  waiting: [finder],
  works: [tips, sort, wrapping, ...others],
  ...over,
});

const doors: ProjectPlacesPanelProps["doors"] = {
  onOpenPage: () => {},
  onDomains: () => {},
  onVersions: () => {},
  onSettings: () => {},
  onOpen: () => {},
  onPlacePage: () => {},
  onManageAddresses: () => {},
  onStartProject: () => {},
  onAskToFix: () => {},
  onRollBack: () => {},
  onReleaseAgain: () => {},
  platformUrl: (projectId) => `https://app.zerops.io/project/${projectId}`,
};

type ProjectPopoverFixture = ComponentProps<typeof ProjectPlacesPopup>;

/** A stand-in for the app bar's project part, the popup open under it. */
const fixture = (
  input: ProjectPlacesInput | undefined,
  over: Partial<Omit<ProjectPlacesPanelProps, "touch">> = {},
): ProjectPopoverFixture => ({
  defaultOpen: true,
  surface: "project-places-popover",
  label: "Plant shop’s places",
  trigger: <Button className="ms-auto me-24 mt-3" size="sm" variant="ghost" />,
  children: (
    <>
      Plant shop
      <Chip>v0.4.1</Chip>
    </>
  ),
  renderContent: (touch) => (
    <ProjectPlacesPanel
      doors={doors}
      faces={faces}
      facts={input}
      fixer="Lark"
      may={{ manageAddresses: true, release: true, start: true }}
      projectName="Plant shop"
      touch={touch}
      {...over}
    />
  ),
});

const manyAddresses = day({
  production: production({ addresses: many("www.plantshop.example") }),
  stages: [stage({ addresses: stage4 })],
  works: [
    tips,
    work("sort", 13, "Sort the plant list by price", {
      addresses: [at("storefront", "sort.prg1.zerops.app"), at("api", "sort-api.prg1.zerops.app")],
    }),
  ],
});
const noDomain = day({
  production: production({ addresses: [at("storefront", "storefront-1a2b.prg1.zerops.app")] }),
  works: [tips, sort],
});
const stopped = (up: "stopped") => ({ up });
const afterMerge = { works: [wrapping] };

export const projectPopoverFixtures = {
  "p87-calm": fixture(day()),
  "p88-hover": fixture(day()),
  "p90-addresses": fixture(manyAddresses),
  "p90-addresses-open": fixture(manyAddresses, { initialOpen: ["live"] }),
  "p91-down": fixture(
    day({ production: production({ up: "down", failed: ["api"], addresses: many("api") }) }),
  ),
  "p92-domain": fixture(noDomain, { initialOpen: ["live"] }),
  "p92-viewer": fixture(noDomain, {
    initialOpen: ["live"],
    may: { manageAddresses: false, release: false, start: false },
  }),
  "p93-others": fixture(day(), { initialOpen: ["others"] }),
  "p94-stages": fixture(
    day({
      stages: [
        stage(),
        stage({ key: "qa", name: "Qa", main: false, projectId: "qa", runs: "release/4.13" }),
        stage({ key: "beta", name: "Beta", main: false, projectId: "beta", runs: "a3f9c1e" }),
      ],
    }),
  ),
  "p95-stopped": fixture(day({ stages: [stage(stopped("stopped"))] })),
  "p96-paused": fixture(
    day({
      production: production(stopped("stopped")),
      stages: [stage(stopped("stopped"))],
      works: [{ ...tips, ...stopped("stopped") }, { ...sort, ...stopped("stopped") }, ...others],
    }),
  ),
  // Its look at a phone's width: open the state in a 390-wide window.
  "p97-phone": fixture(day()),
  "p99-release-failed": fixture(
    day({
      production: production({ release: { kind: "failed", tag: "v0.4.2" } }),
      release: { tag: "v0.4.2", count: 3 },
      waiting: goOut,
      ...afterMerge,
    }),
  ),
  "p5-draft-site": fixture(
    day({
      production: production({ serves: "v0.3.9" }),
      stages: [stage({ runs: "v0.3.9" })],
      release: undefined,
      works: [work("footer", 11, "Tidy the footer links")],
    }),
  ),
  "p54-two-sites": fixture(
    day({
      works: [tips, work("pots", 15, "Pot size on plant cards"), wrapping, ...others],
    }),
  ),
  "p64-merged": fixture(
    day({ release: { tag: "v0.4.2", count: 3 }, waiting: goOut, ...afterMerge }),
    {
      initialOpen: ["stage:stage"],
    },
  ),
  "p67-releasing": fixture(
    day({
      production: production({ release: { kind: "going", tag: "v0.4.2", done: 2, of: 3 } }),
      stages: [stage({ runs: "v0.4.2" })],
      release: undefined,
      ...afterMerge,
    }),
  ),
  "p69-live": fixture(
    day({
      production: production({ serves: "v0.4.2", carried: goOut }),
      stages: [stage({ runs: "v0.4.2" })],
      release: undefined,
      ...afterMerge,
    }),
  ),
  reading: fixture(undefined),
} satisfies Record<string, ProjectPopoverFixture>;
