/**
 * Who merges a project's changes, read from HQ's navigation and set by whoever HQ's structure verb
 * lets (an Owner or Admin): one write through the account's operations (`set-mergers`) that names
 * the list its edit began from, whose answer is the limit as it stands. HQ's navigation says
 * nothing of who merges until a project limits it.
 */
import {
  initialStream,
  organizationMembers,
  OperationStopped,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import type { HqMergers, HqMergersRequest } from "@t3tools/shared/hqMergers";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useDetailDemand, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useZeropsSessionOptional } from "./sessionContext";
import { useAppDraftSettings } from "./useAppDraftSettings";
import { useHqNavigation } from "./useHqOffers";
import { failureWords } from "@t3tools/shared/failureWords";

/** Save, as pressed: under way, or refused in plain words. */
export type MergingPress =
  | { readonly kind: "idle" }
  | { readonly kind: "saving"; readonly sinceMs: number }
  | { readonly kind: "refused"; readonly words: string };

/** Who merges as HQ holds it, and since when; `null`: it limits nothing. */
export type StandingMergers = Pick<HqMergers, "people" | "setAt"> | null;

/** What HQ answered a Save: the limit as it stands after, or the refusal and HQ's code for it. */
export type MergersSaved =
  | { readonly kind: "saved"; readonly mergers: StandingMergers }
  | { readonly kind: "refused"; readonly words: string; readonly code: string | undefined };

export interface AppMergers {
  /** The project, in its organization: an edit belongs to this one alone. */
  readonly target: string;
  /** `undefined` while HQ's navigation has not named the project; `null`: it limits nothing. */
  readonly held: StandingMergers | undefined;
  /** Whether the person changes it; `undefined` while their role is not read. */
  readonly editable: boolean | undefined;
  /** Sets who merges, over the list its edit began from. Absent outside an account. */
  readonly save: ((request: HqMergersRequest) => Promise<MergersSaved>) | undefined;
  /** The draft settings on the same section; their write state lasts across closing it. */
  readonly drafts: ReturnType<typeof useAppDraftSettings>;
}

export function useAppMergers(appId: string): AppMergers {
  const navigation = useHqNavigation();
  const app = navigation?.structure?.apps.find((candidate) => candidate.id === appId);
  const drafts = useAppDraftSettings(appId, app?.newWorkStart, app?.dropDeletesBranch);
  const offer = hqOffer(app?.can, "structure");
  const operations = useAccountOperationsOptional();
  const orgId = useAccountOrgId();
  const save =
    operations === null || orgId === null
      ? undefined
      : (request: HqMergersRequest): Promise<MergersSaved> =>
          operations
            .run(
              { kind: "set-mergers", orgId, appId, ...request },
              { orgId, unobserved: "No answer. Check who can merge before trying again." },
            )
            .then(
              ({ mergers }) => ({ kind: "saved", mergers }),
              (cause: unknown) => ({
                kind: "refused",
                words: failureWords(cause, "The change wasn't saved."),
                code: cause instanceof OperationStopped ? cause.code : undefined,
              }),
            );
  const editable = offer.kind === "unknown" ? undefined : offer.kind === "allowed";
  return {
    target: `${orgId ?? ""}:${appId}`,
    held: app === undefined ? undefined : (app.mergers ?? null),
    editable,
    save,
    drafts,
  };
}

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

/** The organization's member list, held while the caller is drawn: who can be picked. */
export function useMergingMembers(wanted = true): MembersRead {
  const organizationId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  const clientId = wanted ? organizationId : null;
  const orgId = useAccountOrgId();
  useDetailDemand("organizationMembers", undefined, clientId);
  return useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
}
