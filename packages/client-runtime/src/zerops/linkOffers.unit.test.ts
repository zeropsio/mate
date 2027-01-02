import type { ServicePages } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { linkOffers, type PlacedService } from "./linkOffers.ts";

const shopPages = [
  { key: "store", label: "Store", purpose: "app", path: "/" },
  { key: "admin", label: "Admin", purpose: "admin", path: "/app" },
] as const;
const shop = {
  state: "described",
  name: "Obchod",
  usual: "store",
  pages: shopPages,
} as const satisfies ServicePages;

const service = (over: Partial<PlacedService> & Pick<PlacedService, "key" | "part" | "name">) =>
  ({
    changed: true,
    http: true,
    origin: "https://medusapool-a001-4001.prg1.zerops.app",
    ...over,
  }) satisfies PlacedService;
const read = (services: ReadonlyArray<PlacedService>) =>
  linkOffers(services).map(({ name, kind, changed, url }) => [name, kind, changed, url]);

// witness: packages/client-runtime/src/zerops/linkOffers.ts |         : `${name} · ${page.label}`, →         : name,
it("ZV-OFFERNAME: A service's press reads its name on its usual page, and its name and the page's label for each page where it has no usual one; a service that opens nowhere is its state under its name, a tool-only service beside the change is not offered, and a path that would leave its origin opens nothing; breaks: two pages of a service read the same, or a page opens another origin", () => {
  const equal: ServicePages = { state: "described", name: "Obchod", pages: shopPages };
  const unnamed: ServicePages = { state: "described", pages: shopPages };
  expect(
    read([
      service({ key: "medusapool-1", name: "Obchod", part: "medusastage", pages: shop }),
      service({ key: "medusapool-2", name: "Obchod", part: "medusastage", pages: equal }),
      service({ key: "shoppool-3", name: "shop", part: "shopstage", pages: unnamed }),
      service({ key: "webpool-4", name: "web", part: "webstage", pages: { state: "undescribed" } }),
      service({
        key: "apipool-5",
        name: "Sklad",
        part: "apistage",
        pages: { ...shop, name: "Sklad", usual: null },
      }),
      service({
        key: "mailpit",
        name: "Mailpit",
        part: "mailpit",
        changed: false,
        pages: {
          state: "described",
          name: "Mailpit",
          pages: [{ key: "inbox", purpose: "tool", path: "/" }],
        },
      }),
      service({
        key: "docspool-6",
        name: "docs",
        part: "docsstage",
        pages: {
          state: "described",
          pages: [{ key: "away", purpose: "app", path: "//elsewhere.example/x" }],
        },
      }),
    ]),
  ).toEqual([
    ["Obchod", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["Obchod · Store", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["Obchod · Admin", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/app"],
    ["shop · Store", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["shop · Admin", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/app"],
    ["web", "undescribed", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["Sklad", "state", true, undefined],
    ["docs", "page", true, undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/linkOffers.ts |     if (!service.http) return service.beside === true ? [] : [state(name)]; →     if (!service.http) return [state(name)];
it("ZV-OFFERFIRST: A change's offers stand in the order given, a run of its copy with no public listener as its state and a main's preview beside it with none as nothing; two services that would read the same take their part's name; breaks: a worker beside a Draft takes a tile it can never open, or two tiles read the same", () => {
  expect(
    read([
      service({
        key: "workerstage",
        name: "worker",
        part: "workerstage",
        changed: false,
        beside: true,
        http: false,
      }),
      service({ key: "workerpool-1", name: "worker", part: "workerstage", http: false }),
      service({
        key: "apipool-1",
        name: "Obchod",
        part: "apistage",
        pages: { ...shop, usual: "store" },
      }),
      service({
        key: "webpool-1",
        name: "Obchod",
        part: "webstage",
        pages: { ...shop, usual: "store" },
      }),
      service({ key: "webstage", name: "web", part: "webstage", changed: false, beside: true }),
    ]),
  ).toEqual([
    ["worker", "state", true, undefined],
    ["Obchod · api", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["Obchod · web", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["web", "undescribed", false, "https://medusapool-a001-4001.prg1.zerops.app/"],
  ]);
});

// witness: packages/client-runtime/src/zerops/linkOffers.ts |   return distinguished([...tried, ...own], byKey).map( →   return distinguished([...own, ...tried], byKey).map(
it("ZV-OFFERTRY: The opened revision's Try leads its offers in its order, each on the service its repository and setup name (the setup its run names; a run that names none has no Try page): a page by its key reads its label, the usual one the name alone, a literal path its caption; an item whose service, listener or page the copy does not run, or whose path would leave its origin, is left out; the service's own offer of a page the Try already offers is not repeated, the rest follow in the order given; breaks: a Draft's card opens its usual page before the one its result names, a Try names a page that opens elsewhere, or one page stands twice", () => {
  const services = [
    service({
      key: "medusapool-1",
      name: "Obchod",
      part: "medusastage",
      setup: "medusa",
      repo: "medusa",
      ports: [9000],
      changed: false,
      pages: shop,
    }),
    service({
      key: "webpool-2",
      name: "web",
      part: "webstage",
      setup: "web",
      repo: "web",
      origin: "https://webpool-a001-4002.prg1.zerops.app",
      pages: { state: "undescribed" },
    }),
    service({ key: "docspool-3", name: "docs", part: "docs", repo: "docs", changed: false }),
  ];
  expect(
    linkOffers(services, [
      { repo: "medusa", setup: "medusa", page: "admin" },
      { repo: "web", setup: "web", path: "/connections?tab=new", caption: "Connections" },
      { repo: "web", setup: "web", path: "//elsewhere.example/x" },
      { repo: "web", setup: "webstage", path: "/not-its-setup" },
      { repo: "docs", setup: "docs", path: "/no-setup-said" },
      { repo: "gone", setup: "gonestage", path: "/" },
      { repo: "medusa", setup: "medusastage", page: "missing" },
      { repo: "medusa", setup: "medusastage", port: 3000, path: "/elsewhere" },
      { repo: "medusa", setup: "medusa", page: "store" },
    ]).map(({ name, kind, changed, url }) => [name, kind, changed, url]),
  ).toEqual([
    ["Obchod · Admin", "try", false, "https://medusapool-a001-4001.prg1.zerops.app/app"],
    [
      "web · Connections",
      "try",
      true,
      "https://webpool-a001-4002.prg1.zerops.app/connections?tab=new",
    ],
    ["Obchod", "try", false, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["web", "undescribed", true, "https://webpool-a001-4002.prg1.zerops.app/"],
    ["docs", "undescribed", false, "https://medusapool-a001-4001.prg1.zerops.app/"],
  ]);
});

// witness: packages/client-runtime/src/zerops/linkOffers.ts |       path === undefined ? !opened.has(service) : →       path === undefined ||
it("ZV-OFFERSTATE: A service with no page of its own to open, opened by the revision's Try, is that one press under its name, never its bare state beside it; one no Try opens keeps its state; breaks: an API's card shows it twice, the second under its container's host", () => {
  const api = service({
    key: "apipool-5",
    name: "Link shortener",
    part: "apistage",
    setup: "api",
    repo: "api",
    pages: { ...shop, name: "Link shortener", usual: null },
  });
  const offered = (tries: Parameters<typeof linkOffers>[1]) =>
    linkOffers([api], tries).map(({ name, kind, path }) => [name, kind, path]);
  expect(offered([{ repo: "api", setup: "api", path: "/docs" }])).toEqual([
    ["Link shortener", "try", "/docs"],
  ]);
  expect(offered([])).toEqual([["Link shortener", "state", undefined]]);
});
