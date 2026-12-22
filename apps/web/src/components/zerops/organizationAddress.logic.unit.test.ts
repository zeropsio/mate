import { expect, it } from "vite-plus/test";

import { organizationAddressVerdict } from "./organizationAddress.logic";

const at = (
  organizationStatus: Parameters<typeof organizationAddressVerdict>[0]["organizationStatus"],
  organizationIds: ReadonlyArray<string>,
  activeOrganizationId: string | null,
) =>
  organizationAddressVerdict({
    orgId: "org-new",
    status: "signed-in",
    organizationStatus,
    organizationIds,
    activeOrganizationId,
  });

// witness: apps/web/src/components/zerops/organizationAddress.logic.ts | return CHOSEN.has(input.organizationStatus) ? "not-a-member" : "opening"; → return "not-a-member";
it("MN-ORGADDRESS: An address naming an organization opens it once it is the one selected, waits while the session has not chosen on Zerops' answer, and says the person is not a member only once a choice was made without it; breaks: a link to an organization made a moment before says the person is not a member of it.", () => {
  expect(at("loading", ["org-1"], null)).toBe("opening");
  expect(at("selected", ["org-1", "org-new"], "org-1")).toBe("opening");
  expect(at("selected", ["org-1", "org-new"], "org-new")).toBe("open");
  expect(at("selected", ["org-1"], "org-1")).toBe("not-a-member");
  expect(at("needs-selection", ["org-1", "org-2"], null)).toBe("not-a-member");
  expect(
    organizationAddressVerdict({
      orgId: "org-new",
      status: "signed-out",
      organizationStatus: "idle",
      organizationIds: [],
      activeOrganizationId: null,
    }),
  ).toBe("opening");
});
