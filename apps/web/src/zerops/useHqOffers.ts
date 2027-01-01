/**
 * The offers of the organization in view as its structure holds them (`can`,
 * `@t3tools/shared/hqOffers`), decided from the person's live Zerops roles
 * (`@t3tools/shared/zeropsOffers`): each verb's state, and its words.
 * Drawn, never decided here.
 */
import { newProject, type NewProjectRead } from "@t3tools/client-runtime/data/projections/project";
import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  projectPressRefused,
  projectPress,
  UNREAD_PRESS,
  organizationOffer,
  organizationOfferStates,
  organizationRight,
  type OrganizationOffersRead,
} from "@t3tools/client-runtime/data";
import { hqMateOffers, type HqMateOfferStates } from "@t3tools/client-runtime/zerops/hq";
import type { HqOfferState } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";
import { useCallback } from "react";

import { hqNavigationAtom } from "../state/zerops";
import { useAccountDataOptional, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";

const UNKNOWN_CREATE = Atom.make<NewProjectRead>({ kind: "unread" });
const UNREAD = Atom.make<OrganizationOffersRead>({ kind: "unknown" });

/** The organization in view's navigation and the standing of that read. */
export function useHqNavigation() {
  const view = useAtomValue(hqNavigationAtom);
  const organizationId = useAtomValue(accountReadsAtom)?.organization?.organizationId;
  return view.orgId !== organizationId ? null : view;
}

/** The organization in view's structure as HQ last streamed it, whose `can` records the offers are. */
export function useHqStructure() {
  return useHqNavigation()?.structure ?? null;
}

/**
 * What HQ offers the reader of a project, by its id (`hqMateOffers`): of a Mate, following it,
 * its record, leaving its application and where it may go; of a project HQ holds nowhere, writing
 * its Mate's record. `undefined` while HQ's structure is not known.
 */
export function useMateOffers(): (projectId: string) => HqMateOfferStates | undefined {
  const structure = useHqStructure();
  return useCallback(
    (projectId) => (structure === null ? undefined : hqMateOffers(structure, projectId)),
    [structure],
  );
}

/**
 * What the reader may do with the organization in view (`organizationOfferStates`: `create_app`,
 * `structure`, `rename_app`, `add_automated_mate`, `origin_remote`), by verb, from HQ's rights, or
 * their Zerops membership there before HQ's first answer: unknown until either is read, unreadable
 * when the membership's read failed. Another organization's verdict never stands for this one: the
 * key is its id.
 */
export function useOrgOffers(): (verb: string) => HqOfferState {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const read = useProjection(organizationOfferStates, orgId, UNREAD);
  const create = useProjection(newProject, orgId, UNKNOWN_CREATE);
  return useCallback(
    (verb) => {
      if (verb !== "create_app") return organizationOffer(read, verb);
      if (create.kind === "open") return { kind: "allowed" };
      if (create.kind === "closed") return { kind: "refused", reason: create.reason };
      return { kind: "unknown" };
    },
    [read, create],
  );
}

/**
 * Whether one of HQ's rights over the organization in view is the reader's (`organizationRight`):
 * its structure and settings, its team and who reaches its projects, handing Mates over.
 */
export function useOrgRight(verb: Parameters<typeof organizationRight>[1]): boolean {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const active = useZeropsSessionOptional()?.activeOrganization ?? undefined;
  const read = useProjection(organizationOfferStates, orgId, UNREAD);
  return organizationRight(read, verb, orgId === null || active?.id === orgId ? active : undefined);
}

/** HQ's answer about one act on a project of the organization in view (`projectPress`). */
export function useProjectPress(appId: string, act: Parameters<typeof projectPress>[1]) {
  return projectPress(
    useHqStructure()?.apps.find((app) => app.id === appId),
    act,
  );
}

export function useAddMateOffer(): (groupId: string) => HqOfferState {
  const structure = useHqStructure();
  return useCallback(
    (groupId) => {
      const app = structure?.apps.find((candidate) => candidate.id === groupId);
      const answer = projectPress(app, "add_mate");
      if (answer === UNREAD_PRESS) return { kind: "unknown" };
      if (answer.kind === "offered") {
        const refused = projectPressRefused(answer);
        return { kind: "allowed", ...(refused === undefined ? {} : { refused }) };
      }
      return answer.kind === "held"
        ? { kind: "refused", reason: answer.why, passing: true }
        : { kind: "refused", reason: answer.why };
    },
    [structure],
  );
}
