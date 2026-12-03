/**
 * Who merges a project's changes, read from HQ's navigation and set by whoever HQ's structure verb
 * lets (an Owner or Admin): one write through the account's operations (`set-mergers`), whose
 * answer is the limit as it stands. HQ's navigation says nothing of who merges until a project
 * limits it.
 */
import {
  shownMergers,
  type MergersPeople,
  initialStream,
  organizationMembers,
  sameMergers,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";
import { useRef, useState } from "react";

import { useAccountOrgId, useDetailDemand, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useZeropsSessionOptional } from "./sessionContext";
import { useAppDraftModes } from "./useAppDraftModes";
import { useHqStructure } from "./useHqOffers";

/** The merge policy write, in progress or refused in the control that sent it. */
export type MergingPress =
  | { readonly kind: "idle" }
  | { readonly kind: "applying" }
  | { readonly kind: "refused"; readonly choice: "everyone" | "limited"; readonly words: string };

export interface AppMergers {
  /** `undefined` while HQ's navigation has not named the project; `null`: it limits nothing. */
  readonly people: MergersPeople | undefined;
  /** Whether the person changes it; `undefined` while their role is not read. */
  readonly editable: boolean | undefined;
  readonly press: MergingPress;
  /** Sets who merges and reports whether HQ took the write. Absent outside an account. */
  readonly apply: ((people: MergersPeople) => Promise<boolean>) | undefined;
  /** The draft controls on the same section. */
  readonly modes: ReturnType<typeof useAppDraftModes>;
}

const IDLE: MergingPress = { kind: "idle" };

export function useAppMergers(appId: string): AppMergers {
  const app = useHqStructure()?.apps.find((candidate) => candidate.id === appId);
  const modes = useAppDraftModes(appId, app?.draftMode, app?.automaticSteps, app?.newWorkStart);
  const offer = hqOffer(app?.can, "structure");
  const operations = useAccountOperationsOptional();
  const orgId = useAccountOrgId();
  const inFlight = useRef(false);
  const [press, setPress] = useState(IDLE);
  const [answer, setAnswer] = useState<Parameters<typeof shownMergers>[1]>(null);
  const held = app === undefined ? undefined : (app.mergers?.people ?? null);
  // The answer stands in only until HQ's navigation moves: from then on the navigation is read,
  // whatever it says later.
  if (answer !== null && held !== undefined && !sameMergers(held, answer.over)) setAnswer(null);
  const apply = async (people: MergersPeople) => {
    if (operations === null || orgId === null || held === undefined || inFlight.current)
      return false;
    inFlight.current = true;
    setPress({ kind: "applying" });
    try {
      const { mergers } = await operations.run(
        { kind: "set-mergers", orgId, appId, people },
        { orgId, unobserved: "HQ isn't answering. Check who can merge when it returns." },
      );
      setAnswer({ over: held, now: mergers?.people ?? null });
      setPress(IDLE);
      return true;
    } catch (cause) {
      setPress({
        kind: "refused",
        choice: people === null ? "everyone" : "limited",
        words: cause instanceof Error ? cause.message : "HQ did not take this change.",
      });
      return false;
    } finally {
      inFlight.current = false;
    }
  };
  return {
    people: held === undefined ? undefined : shownMergers(held, answer),
    editable: offer.kind === "unknown" ? undefined : offer.kind === "allowed",
    press,
    apply: operations === null || orgId === null ? undefined : apply,
    modes,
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
export function useMergingMembers(): MembersRead {
  const clientId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  const orgId = useAccountOrgId();
  useDetailDemand("organizationMembers", undefined, clientId);
  return useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
}
