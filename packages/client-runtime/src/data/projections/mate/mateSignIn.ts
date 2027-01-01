import { classifyZeropsAgentAuth } from "@t3tools/shared/zeropsAgentAuth";
import { MATE_PROJECT_LINKS } from "../../families/mateLink.ts";
import { placementsScope, type MatePartsValue } from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { finishesSignIn, loginInFlight } from "../../../zerops/agentLogin.ts";
import {
  mateSignInStanding,
  UNKNOWN_MATE_SIGN_IN,
  type MateSignInStanding,
} from "../../../zerops/mateSignIn.ts";
import { sameValue } from "../equal.ts";
import { hqMateOverview } from "../hqMates.ts";
import { mateFeed } from "../mateFeeds.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import { asksViewerToSignIn } from "./mateSignInAsk.ts";
import { mateComputerOf, mateLinkedNow } from "./mateComputer.ts";
import { mateAwake } from "./mateUp.ts";

function linkedEnvironment(read: ProjectionReads, { orgId, projectId }: MateProjectKey) {
  for (const id of read.index(MATE_PROJECT_LINKS, projectId)) {
    const link = read.fact("mateLink", id);
    if (link.kind !== "known" || link.value.orgId !== orgId || !link.value.shown) continue;
    const { credential } = link.value.environment;
    if (credential.kind === "held") return credential.environmentId;
  }
  return undefined;
}

/** Who signs each of a placed Mate's logins in now, as HQ says it; none while unread. */
export function mateSignersOf(
  read: ProjectionReads,
  { orgId, projectId }: MateProjectKey,
): MatePartsValue["signedInNow"] | undefined {
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const parts = read.fact("mateParts", projectId);
  if (parts.kind !== "known") return undefined;
  return parts.value.signedInNow;
}

/**
 * Every Mate surface reads this same standing, whether it holds the reader on its sign-in included
 * (`asksViewer`). HQ's overview covers tabs without a Mate link.
 */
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
    const parts = read.fact("mateParts", key.projectId);
    if (parts.kind !== "known") return UNKNOWN_MATE_SIGN_IN;
    const { person, mate } = record.value;
    // It waits for a new key, or another organization has it: no sign-in here brings it back.
    if (mate?.keyRefused === true || mate?.elsewhereSince !== undefined)
      return UNKNOWN_MATE_SIGN_IN;
    const { everSignedIn, signedInNow } = parts.value;
    const overview = read.derived(hqMateOverview, key);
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
    const standing = mateSignInStanding({
      viewer: key.viewer,
      entry: person?.entry,
      mine: person?.mine,
      signers: signedInNow,
      everSignedIn: Object.keys(everSignedIn ?? {}).length > 0,
      automated: mate?.automated === true,
      identity: overview?.identity,
      logins: overview?.logins,
      signingIn,
      finishes: finishesSignIn(snapshot?.agents ?? [], key.viewer),
    });
    const up = mateAwake(mateComputerOf(read, key), mateLinkedNow(read, key));
    return asksViewerToSignIn(standing, up) ? { ...standing, asksViewer: true } : standing;
  },
};
