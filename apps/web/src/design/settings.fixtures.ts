import { ZeropsUserId } from "@t3tools/contracts";

import type { FlowEvidence } from "./mount";

export const settingsViewer = {
  user: {
    id: ZeropsUserId.make("settings-viewer"),
    fullName: "Dana Park",
    email: "dana@example.test",
  },
  activeOrganization: {
    id: "settings-org",
    membershipId: "settings-membership",
    name: "Studio",
    roleCode: "OWNER",
  },
} satisfies FlowEvidence["viewer"];
