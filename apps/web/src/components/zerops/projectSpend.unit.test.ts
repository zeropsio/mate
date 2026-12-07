import { expect, it } from "vite-plus/test";

import { overviewPeople } from "./projects/accessTable.logic";

// witness: apps/web/src/components/zerops/projects/accessTable.logic.ts | if (places === undefined) return { kind: "reading" } as const; → if (places === undefined) return overviewPeople({ ...base, places: [] });
it("MN484: A project's Overview counts nobody while HQ has not named its places, so the people its grants bring in are counted in the first count it shows; breaks: the Access card shows the organization's people by role, then takes them back", () => {
  const base = {
    members: {
      known: true,
      status: "ready",
      refused: false,
      list: [
        {
          id: "ada-membership",
          userId: "ada",
          status: "ACTIVE",
          roleCode: "OWNER",
          user: { id: "ada", fullName: "Ada" },
        },
      ],
    },
    grants: {},
    owners: {},
    pictures: {},
    viewerUserId: "ada",
    viewer: undefined,
  } as const;
  expect({
    unnamed: overviewPeople({ ...base, places: undefined }).kind,
    none: overviewPeople({ ...base, places: [] }).kind,
  }).toEqual({ unnamed: "reading", none: "people" });
});
