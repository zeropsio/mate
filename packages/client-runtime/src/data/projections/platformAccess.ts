/** Platform admission from the owner's retained project evidence; never expires on a clock. */
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import { resolveMateProjectRole } from "../../zerops/mateAccess.ts";
import type { Projection } from "../store.ts";
import { projectEvidenceFor } from "./projects.ts";
import { sameValue } from "./equal.ts";

type PlatformAccess =
  | { readonly kind: "allowed"; readonly role: string; readonly verifying: boolean }
  | { readonly kind: "unknown" | "denied" | "deleted" };
export interface PlatformAccessKey {
  readonly orgId: string;
  readonly projectId: string;
  readonly viewer: ZeropsOrganization | undefined;
}
export const platformAccess: Projection<PlatformAccessKey, PlatformAccess> = {
  name: "platformAccess",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, { orgId, projectId, viewer }) => {
    const row = projectEvidenceFor(read, orgId)(projectId);
    if (row.kind === "deleted" || row.kind === "denied") return { kind: row.kind };
    if ((row.kind !== "known" && row.kind !== "verifying") || viewer === undefined)
      return { kind: "unknown" };
    const role = resolveMateProjectRole({ project: row.project, viewer });
    // Inventory keeps the last readable row while an operation waits for verification.
    if (role === "unknown") return { kind: "unknown" };
    return role === "NO_ACCESS"
      ? { kind: "denied" }
      : { kind: "allowed", role, verifying: row.kind === "verifying" };
  },
  equals: sameValue,
};
