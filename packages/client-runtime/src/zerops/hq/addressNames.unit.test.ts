import { expect, it } from "vite-plus/test";

import { addressNames } from "./addressNames.ts";

const APP = "11111111-1111-4111-8111-111111111111";
const ENVIRONMENT = "22222222-2222-4222-8222-222222222222";

// witness: packages/client-runtime/src/zerops/hq/addressNames.ts | ^/(?:group|change)/ → ^/(?:group)/
it("HQE-ADDRESS-NAMES: An address names the project, change, Mate or conversation it opens, and any other names nothing; breaks: a link opens in the wrong organization, or a page that names nothing takes the choice from the person", () => {
  const named = (path: string) => addressNames(path);
  for (const path of [
    `/group/${APP}`,
    `/group/${APP}/board`,
    `/group/${APP}/settings`,
    `/change/${APP}/7`,
  ])
    expect(named(path)).toEqual({ appId: APP });
  expect(named("/mate/v1")).toEqual({ projectId: "v1" });
  expect(named(`/${ENVIRONMENT}/v2`)).toEqual({ environmentId: ENVIRONMENT });
  for (const path of [
    "/",
    "/zerops",
    "/mate/new/v3",
    "/settings/team",
    "/draft/v4",
    "/chat-link",
    `/org/v5/${ENVIRONMENT}/v2`,
  ])
    expect(named(path)).toBeNull();
});
