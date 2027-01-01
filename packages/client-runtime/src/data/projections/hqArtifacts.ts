/**
 * An application's public links as a screen reads them: the list HQ holds, whether the reader may
 * make, change and turn off links there, and where this account's latest press on each link stands.
 */
import type { HqArtifact } from "@t3tools/shared/hqArtifacts";
import { appPermission } from "@t3tools/shared/zeropsPermissions";
import { appLinksId, appLinksScope, type AppLinksKey } from "../families/hqArtifacts.ts";
import { hqAppsScope, knownStructure, placementsScope } from "../families/hqNavigation.ts";
import { ARTIFACT_UNRESOLVED } from "../operations/hqArtifacts.ts";
import { rightDecision } from "../../zerops/hq/projectPress.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { actionOf, type AutomationAction } from "./hqAutomation.ts";
import { lastOrganizationMay, mayOf } from "./hqRights.ts";
import { decided, livePermissionFacts } from "./permissionFacts.ts";

/** A press on a link. */
export type LinkVerb = "publish" | "update" | "extend" | "withdraw";

/** A press on a link, and where it stands. */
export interface LinkPressed {
  readonly verb: LinkVerb;
  readonly action: AutomationAction<LinkVerb>;
}

export interface AppLinksRead {
  readonly links:
    | { readonly state: "unread" | "reading" | "withheld" }
    | {
        readonly state: "known";
        /** The live ones, newest first. */
        readonly links: ReadonlyArray<HqArtifact>;
        /** Its last read failed: what is shown is what HQ said before. */
        readonly stale: boolean;
      }
    | { readonly state: "failed"; readonly words: string };
  /**
   * Whether the reader makes, updates, extends and turns off its links: whoever may push to its
   * repositories (`appPermission` `push_repo`, HQ's `MayPut`). `undefined` until Zerops is read.
   */
  readonly writes: boolean | undefined;
  /**
   * This account's latest press on each link, by what the link is of (`linkSubject`): which it was,
   * and where it stands.
   */
  readonly actions: Readonly<Record<string, LinkPressed>>;
}

/** Whether the reader may write the application's links, as HQ says it (`push_repo`). */
function linkWrites(read: ProjectionReads, { orgId, appId }: AppLinksKey): boolean | undefined {
  if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return undefined;
  const structure = knownStructure(read, appId);
  if (structure === undefined) return undefined;
  const may = mayOf(lastOrganizationMay(read, orgId), structure.may);
  if (may !== undefined) return rightDecision(may, "push_repo")?.allow;
  const projectIds =
    structure.projectIds ??
    read.members(placementsScope(orgId)).ids.filter((projectId) => {
      const placement = read.fact("placement", projectId);
      return placement.kind === "known" && placement.value.appId === appId;
    });
  return decided(
    livePermissionFacts(read, orgId),
    projectIds,
    (facts) => appPermission(facts, "push_repo", projectIds).allow,
  );
}

const NO_ACTIONS: AppLinksRead["actions"] = {};

export const appLinks: Projection<AppLinksKey, AppLinksRead> = {
  name: "appLinks",
  keyOf: appLinksId,
  derive: (read, key) => {
    const fact = read.fact("hqAppArtifacts", appLinksId(key));
    const stream = read.stream(appLinksScope(key));
    const links: AppLinksRead["links"] =
      fact.kind === "known"
        ? { state: "known", links: fact.value, stale: stream.fault !== null }
        : fact.kind === "withheld"
          ? { state: "withheld" }
          : stream.fault !== null
            ? { state: "failed", words: stream.fault.message }
            : {
                state:
                  stream.phase === "baselining" || stream.phase === "connecting"
                    ? "reading"
                    : "unread",
              };
    const writes = linkWrites(read, key);
    // This account's own records of its presses: one never published is none made here.
    const requests = read.fact("hqArtifactRequests", appLinksId(key));
    if (requests.kind !== "known") return { links, writes, actions: NO_ACTIONS };
    const actions = Object.fromEntries(
      Object.entries(requests.value).map(([subject, requestId]) => {
        const record = read.operation(requestId);
        const verb: LinkVerb =
          record?.intent.kind === "artifact-write" ? record.intent.write.kind : "publish";
        return [subject, { verb, action: actionOf(record, () => verb, ARTIFACT_UNRESOLVED) }];
      }),
    );
    return { links, writes, actions };
  },
  equals: sameValue,
};
