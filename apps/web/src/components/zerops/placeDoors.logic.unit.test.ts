import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { expect, it } from "vite-plus/test";

import { placeSitesOf } from "./place/placeDoors.logic";

const address = (host: string, open: boolean, frontDoor?: true): AppAddress => ({
  ...(frontDoor === undefined ? {} : { frontDoor }),
  key: host,
  host,
  url: `https://${host}`,
  place: "production",
  kind: "production",
  state: open ? "live" : "pending",
  answers: open ? "serves" : "unknown",
  open,
  listed: open,
  tab: host,
  line: [host],
  versionKey: undefined,
});

// witness: apps/web/src/components/zerops/place/placeDoors.logic.ts | !line.addresses.some(({ open }) => open) → !line.addresses.some(({ open, frontDoor }) => open && frontDoor === true)
it("MN-SITESDOOR: A place offers its Sites while any of its addresses answers, its front door down or unnamed included, and none while nothing answers; breaks: the Sites door vanishes while the shop restarts though its API answers", () => {
  const line = (addresses: ReadonlyArray<AppAddress>) =>
    placeSitesOf(
      {
        projectId: "shop-prod",
        kind: "production",
        addresses,
      },
      "shop",
    );
  const api = address("api.shop.example", true);
  expect(line([address("shop.example", false, true), api])).toEqual({
    groupId: "shop",
    kind: "production",
    projectId: "shop-prod",
  });
  expect(line([api])).toBeDefined();
  expect(line([address("shop.example", false, true)])).toBeUndefined();
});
