import { classifyZeropsAgentAuth } from "@t3tools/shared/zeropsAgentAuth";
import { MATE_PROJECT_LINKS } from "../families/mateLink.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { loginInFlight } from "../../zerops/agentLogin.ts";
import {
  mateSignInStanding,
  UNKNOWN_MATE_SIGN_IN,
  type MateSignInStanding,
} from "../../zerops/mateSignIn.ts";
import type { PlacementValue } from "../families/hqNavigation.ts";
import { sameValue } from "./equal.ts";
import { hqMateOverview } from "./hqMates.ts";
import { mateFeed } from "./mateFeeds.ts";
import type { MateProjectKey } from "./mateAttention.ts";

function linkedEnvironment(read: ProjectionReads, { orgId, projectId }: MateProjectKey) {
  for (const id of read.index(MATE_PROJECT_LINKS, projectId)) {
    const link = read.fact("mateLink", id);
    if (link.kind !== "known" || link.value.orgId !== orgId || !link.value.shown) continue;
    const { credential } = link.value.environment;
    if (credential.kind === "held") return credential.environmentId;
  }
  return undefined;
}

/** Who signs each of a Mate's logins in now, as HQ says it (`signedInNow`); none while unread. */
export const mateSigners: Projection<MateProjectKey, PlacementValue["signedInNow"] | undefined> = {
  name: "mateSigners",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  derive: (read, { orgId, projectId }) => {
    if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
    const record = read.fact("placement", projectId);
    if (record.kind !== "known") return undefined;
    return record.value.signedInNow;
  },
};

/** Every Mate surface reads this same standing. HQ's overview covers tabs without a Mate link. */
export const mateSignIn: Projection<
  MateProjectKey & { readonly viewer: string | undefined },
  MateSignInStanding
> = {
  name: "mateSignIn",
  keyOf: ({ orgId, projectId, viewer }) => JSON.stringify([orgId, projectId, viewer]),
  equals: sameValue,
  derive: (read, key) => {
    if (!read.members(placementsScope(key.orgId)).ids.includes(key.projectId))
      return UNKNOWN_MATE_SIGN_IN;
    const record = read.fact("placement", key.projectId);
    if (record.kind !== "known") return UNKNOWN_MATE_SIGN_IN;
    const { person, mate, everSignedIn, signedInNow } = record.value;
    const overview = hqMateOverview.derive(read, key);
    const environmentId = linkedEnvironment(read, key) ?? overview?.identity?.environmentId;
    const auth =
      environmentId === undefined
        ? undefined
        : mateFeed("mateAgentAuth").derive(read, {
            family: "mateAgentAuth",
            environmentId,
            input: {},
          });
    const snapshot =
      auth?.state === "known" && auth.freshness.kind === "live" && auth.value.available
        ? auth.value
        : undefined;
    const signingIn =
      snapshot?.agents.some(
        (agent) =>
          loginInFlight(agent.login?.phase) ||
          (agent.login?.phase === "succeeded" &&
            classifyZeropsAgentAuth(agent).kind === "registering"),
      ) === true ||
      snapshot?.logins?.some((login) => !login.default && loginInFlight(login.login?.phase)) ===
        true;
    return mateSignInStanding({
      viewer: key.viewer,
      entry: person?.entry,
      ownerUserId: person?.ownerUserId,
      mine: person?.mine,
      signers: signedInNow,
      everSignedIn: Object.keys(everSignedIn ?? {}).length > 0,
      automated: mate?.automated === true,
      identity: overview?.identity,
      logins: overview?.logins,
      signingIn,
    });
  },
};
