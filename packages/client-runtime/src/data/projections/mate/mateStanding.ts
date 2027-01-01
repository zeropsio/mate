import { mateBirthReadOf, sharedBirths } from "../birthProgress.ts";
import { hqMateOverview } from "../hqMates.ts";
import { mateAttention, navigationLive, type MateProjectKey } from "../mateAttention.ts";
import { operationOpen } from "../placeOperations.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { knownMateParts, knownStructure, placementsScope } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";
import { mateHasNoContainer } from "../../../zerops/candidates.ts";
import { MATE_WORD } from "../../../zerops/mateWord.ts";
import { readerReach } from "./index.ts";
import { mateConversation, type MateActivityInput } from "./mateActivity.ts";
import { mateComputerOf, ownComputer } from "./mateComputer.ts";
import { placedMateName } from "./mateName.ts";
import { mateSignIn } from "./mateSignIn.ts";
import { mateStands, olderHq, type MateStandsInput } from "./mateStands.ts";
import { computerPower } from "./mateState.ts";
import { mateStoppedBy } from "./mateStoppedBy.ts";

/** The current reader's standing, with the presses offered by the existing controls. */
export function mateStandingOf(
  read: ProjectionReads,
  key: MateProjectKey,
  view: Omit<MateActivityInput, "attention" | "overview" | "previous" | "visitedAt"> & {
    readonly allowed: MateStandsInput["allowed"];
    readonly upcoming: (iso: string) => string;
    readonly past: (iso: string) => string;
    readonly elapsed: (iso: string) => string;
  },
) {
  const { orgId, projectId } = key;
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known") return undefined;
  const { mate, appId } = placement.value;
  const viewer = zeropsViewerId(read, orgId);
  const setup = mateBirthReadOf(
    read.derived(sharedBirths, { orgId, personId: viewer ?? "" }),
    projectId,
  );
  const birth = setup.kind === "open" ? setup.birth : undefined;
  if (!mate && !birth) return undefined;
  const app = appId == null ? undefined : knownStructure(read, appId)?.operation;
  const deleting =
    app?.kind === "app_deletion" &&
    operationOpen(app) &&
    app.steps?.some((step) => step.projectId === projectId && step.state !== "gone");
  const operation = deleting ? app : (birth?.deletion ?? placement.value.operation ?? undefined);
  const parts = knownMateParts(read, projectId);
  const overview = read.derived(hqMateOverview, key);
  const presence = overview?.presence;
  const told =
    parts?.act !== undefined && parts.link !== undefined
      ? { act: parts.act, link: parts.link }
      : olderHq({ state: parts?.state, presence, birth, operation, keyRefused: mate?.keyRefused });
  // Its placement says it where the reader gets no parts of a project another organization has.
  const hq = mate?.elsewhereSince === undefined ? told : { ...told, link: "elsewhere" as const };
  const project = read.fact("project", projectId);
  const own = ownComputer(read, key);
  const fresh = own?.current === true;
  const computer =
    fresh && mateHasNoContainer(own.computer)
      ? "missing"
      : computerPower(mateComputerOf(read, key) ?? {}, null).word;
  const stopped = computer === "stopped" ? mateStoppedBy(read, key) : undefined;
  const signIn = read.derived(mateSignIn, { ...key, viewer });
  const reach = read.derived(readerReach, key);
  const allowed = view.allowed.filter((action) => {
    switch (action) {
      case "open":
        return reach.conversation.read;
      case "answer":
      case "try-again":
        return reach.conversation.write;
      case "start":
      case "stop":
      case "restart":
        return reach.doors.work;
      default:
        return true;
    }
  });
  const conversation = mateConversation(
    {
      ...view,
      visitedAt: undefined,
      attention: read.derived(mateAttention, key),
      overview,
    },
    signIn,
    parts?.waits ?? [],
    view.upcoming,
  );
  return mateStands({
    ...hq,
    operation,
    birth,
    conversation,
    allowed,
    name:
      placedMateName(read, projectId, project.kind === "known" ? (project.value.name ?? "") : "")
        ?.name || MATE_WORD,
    computer: computer === "late stop" ? "stopped" : computer,
    current: read.derived(navigationLive, orgId),
    fresh,
    version: overview?.identity?.serverVersion,
    failedUpdate: parts?.failedUpdate ?? (parts?.state === "update_failed" ? true : undefined),
    automated: mate?.automated,
    keyRefused: mate?.keyRefused,
    keyWithoutProject: mate?.keyRefused && mate.keyWithoutProject,
    stoppedBy: stopped && { ...stopped, at: view.past(stopped.at) },
    elapsed: presence && !presence.online ? view.elapsed(presence.since) : undefined,
    actor: operation?.madeBy ? zeropsPeople(read, orgId).get(operation.madeBy)?.called : undefined,
  });
}
