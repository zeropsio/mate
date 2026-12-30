import { expect, it } from "vite-plus/test";

import { appAccessActions } from "./appAccess.ts";

const viewer = (roleCode: string) => ({ roleCode, membershipId: "cu-me" });
const member = (roleCode: string, pending = false, id = "cu-them") => ({ id, roleCode, pending });

// witness: packages/client-runtime/src/zerops/appAccess.ts | if (member.id === viewer.membershipId || roleAtLeast(member.roleCode, "ADMIN")) return null; → if (roleAtLeast(member.roleCode, "ADMIN")) return null;
it("ZV60: Only an organization owner or admin changes a member's access to an application, never an owner's or an admin's nor their own, and nobody while the viewer is unknown; an invitation not joined yet is withdrawn, not removed", () => {
  expect(appAccessActions({ viewer: viewer("OWNER"), member: member("NO_ACCESS") })).toEqual({
    end: "remove",
  });
  expect(appAccessActions({ viewer: viewer("ADMIN"), member: member("BASIC_USER") })).toEqual({
    end: "remove",
  });
  expect(appAccessActions({ viewer: viewer("OWNER"), member: member("NO_ACCESS", true) })).toEqual({
    end: "withdraw",
  });
  expect(appAccessActions({ viewer: viewer("OWNER"), member: member("ADMIN") })).toBeNull();
  expect(appAccessActions({ viewer: viewer("ADMIN"), member: member("OWNER") })).toBeNull();
  expect(
    appAccessActions({ viewer: viewer("OWNER"), member: member("BASIC_USER", false, "cu-me") }),
  ).toBeNull();
  expect(
    appAccessActions({ viewer: viewer("BASIC_USER"), member: member("NO_ACCESS") }),
  ).toBeNull();
  expect(appAccessActions({ viewer: undefined, member: member("NO_ACCESS") })).toBeNull();
});
