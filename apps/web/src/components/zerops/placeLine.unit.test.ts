import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { placeLineAddress } from "./system/PlaceLine.logic";

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts | web.length > 0 ? web : addresses → addresses
it("MN400: Production's place opens the offered web service when both web and an API have addresses", () => {
  const address = (part: string, host: string): AppAddress => ({
    key: host,
    host,
    url: `https://${host}`,
    place: "production",
    kind: "production",
    part,
    answers: "serves",
    tab: "Live",
    line: ["Live"],
    versionKey: undefined,
  });
  const api = address("api", "example-api.zerops.app");
  const web = address("web", "example-web.zerops.app");
  const domain = address("web", "shop.example.test");

  expect(placeLineAddress({ kind: "production", addresses: [api, web] })).toBe(web);
  expect(placeLineAddress({ kind: "production", addresses: [api, web, domain] })).toBe(domain);
  expect(
    placeLineAddress({ kind: "production", addresses: [api, { ...web, answers: "stopped" }] }),
  ).toBe(api);
});
