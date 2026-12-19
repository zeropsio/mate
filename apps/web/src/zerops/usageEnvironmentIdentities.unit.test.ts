import { expect, it } from "vite-plus/test";
import { usageBaselineStatus } from "./usageEnvironmentIdentities";

// witness: apps/web/src/zerops/usageEnvironmentIdentities.ts | (input.navigation.capped || input.navigation.unreachable) → input.navigation.capped
it("CDS-USAGE-HQ-UNREACHABLE: Usage's owners stop resolving and say unavailable once HQ failing its first answer is unreachable past its grace, as the menu says it; breaks: usage stays resolving until HQ's retries cap.", () => {
  const input = {
    orgId: "org",
    navigationOrgId: "org",
    navigation: {
      read: "reading" as const,
      refusal: null,
      capped: false,
      unreachable: false,
      updateRequired: false,
    },
    placement: { complete: false },
    listing: "known" as const,
  };
  expect(usageBaselineStatus(input)).toBe("resolving");
  expect(
    usageBaselineStatus({ ...input, navigation: { ...input.navigation, unreachable: true } }),
  ).toBe("unavailable");
  expect(usageBaselineStatus({ ...input, navigation: { ...input.navigation, capped: true } })).toBe(
    "unavailable",
  );
});
