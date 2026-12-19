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

const service = (over: Partial<PlacedService> & Pick<PlacedService, "key" | "part">) =>
  ({
    changed: true,
    http: true,
    origin: "https://medusapool-a001-4001.prg1.zerops.app",
    ...over,
  }) satisfies PlacedService;
const read = (services: ReadonlyArray<PlacedService>) =>
  linkOffers(services).map(({ name, kind, changed, url }) => [name, kind, changed, url]);

// witness: packages/client-runtime/src/zerops/linkOffers.ts |         : `${name} · ${page.label}`, →         : name,
it("ZV-OFFERNAME: A service's press reads its name on its usual page, its name and the page's label for each page where it has no usual one, and its part's name where its file names none or it has no entry; a service that opens nowhere is its state under its name, a tool-only service beside the change is not offered, and a path that would leave its origin opens nothing; breaks: two pages of a service read the same, a Draft's tile reads its long host, or a page opens another origin", () => {
  const equal: ServicePages = { state: "described", name: "Obchod", pages: shopPages };
  const unnamed: ServicePages = { state: "described", pages: shopPages };
  expect(
    read([
      service({ key: "medusapool-1", part: "medusastage", pages: shop }),
      service({ key: "medusapool-2", part: "medusastage", pages: equal }),
      service({ key: "shoppool-3", part: "shopstage", pages: unnamed }),
      service({ key: "webpool-4", part: "webstage", pages: { state: "undescribed" } }),
      service({
        key: "apipool-5",
        part: "apistage",
        pages: { ...shop, name: "Sklad", usual: null },
      }),
      service({
        key: "mailpit",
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

// witness: packages/client-runtime/src/zerops/linkOffers.ts |     if (!service.http) return service.beside === true ? [] : [state(part)]; →     if (!service.http) return [state(part)];
it("ZV-OFFERFIRST: A change's offers stand changed first, each in the order given, a run of its copy with no public listener as its state and a main's preview beside it with none as nothing; two services that would read the same take their part's name; breaks: a caller stands before the page the change made, a worker beside a Draft takes a tile it can never open, or two tiles read the same", () => {
  expect(
    read([
      service({ key: "webstage", part: "webstage", changed: false, beside: true }),
      service({
        key: "workerstage",
        part: "workerstage",
        changed: false,
        beside: true,
        http: false,
      }),
      service({ key: "workerpool-1", part: "workerstage", http: false }),
      service({ key: "apipool-1", part: "apistage", pages: { ...shop, usual: "store" } }),
      service({ key: "webpool-1", part: "webstage", pages: { ...shop, usual: "store" } }),
    ]),
  ).toEqual([
    ["worker", "state", true, undefined],
    ["Obchod · api", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["Obchod · web", "page", true, "https://medusapool-a001-4001.prg1.zerops.app/"],
    ["web", "undescribed", false, "https://medusapool-a001-4001.prg1.zerops.app/"],
  ]);
});
