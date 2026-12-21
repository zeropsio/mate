import { oneOrMany } from "@t3tools/shared/listWords";
import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { useAccountDataOptional } from "~/zerops/accountData";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import { isRecipeChange } from "@t3tools/client-runtime/zerops/projectFlow";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  changeStandingLine,
  type ChangeStandingLine,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "~/zerops/review";

/**
 * The changes the application menu lists and counts: its code changes, a part-adding one among
 * them (`isRecipeChange`). The menu has no item for a recipe change, so counting one would give a
 * waiting count and a Mate line that lead nowhere; the Board and the projects page show every
 * change HQ lists.
 */
export function applicationChangeStandings<
  Change extends { readonly repos: ReadonlyArray<{ readonly repo: string }> },
>(changes: ReadonlyArray<Change> | undefined): ReadonlyArray<Change> | undefined {
  return changes?.filter((change) => !isRecipeChange(change));
}

/** A change the menu's jump box finds: its standing line where the reader has a press on it. */
export interface MenuStandingItem {
  /** `#number`. */
  readonly key: string;
  readonly target: Extract<ReviewTarget, { readonly kind: "change" }>;
  /** "Weather dashboard #12" while it waits on the reader, as Needs you names it; else "#12". */
  readonly label: string;
  /** Its Mate, by name. */
  readonly by: { readonly name: string } | undefined;
  readonly mateProjectId?: string | undefined;
  readonly standingLine: ChangeStandingLine;
}

export function menuStandingItem(input: {
  readonly change: HqNavigationChange;
  readonly groupId: string;
  readonly by: MenuStandingItem["by"];
  /** The title of the wait it stands in. */
  readonly title?: string | undefined;
  readonly reader: StandingReader;
  readonly mateProjectId?: string | null | undefined;
}): MenuStandingItem | undefined {
  const { change, groupId, by, reader } = input;
  const line = changeStandingLine(change, reader);
  if (line === undefined) return undefined;
  const reference = `#${String(change.number)}`;
  return {
    key: reference,
    target: { kind: "change", groupId, number: change.number },
    label: input.title === undefined ? reference : `${input.title} ${reference}`,
    by,
    mateProjectId:
      input.mateProjectId === null ? undefined : (input.mateProjectId ?? change.mateProjectId),
    standingLine: line,
  };
}

/** What waits for production, as the menu's release mark tells it (`releaseWaits`). */
export interface ReleaseWaiting {
  /** How many changes the release carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** It waits for the project's first production, which Put it live makes. */
  readonly first?: true;
}

/** The release mark's words: what waits for production, or for the first. */
export function releaseTagTip(release: ReleaseWaiting): string {
  const { count } = release;
  // Before a first production a release may carry changes outside production's setup, uncounted.
  if (count <= 0)
    return release.first === true ? "Ready for the first production" : "Ready for production";
  const waits = oneOrMany(count, "1 change waits", `${String(count)} changes wait`);
  return release.first === true ? `${waits} for the first production` : `${waits} for production`;
}

/**
 * What the chat reads of one Mate's work from the mounted account: its application's changes
 * (`shownHqAppChangesAtom`), whether HQ's navigation is live, and the people HQ names.
 */
export function useZeropsMateStanding(mate: ZeropsMateIdentity | undefined) {
  const session = useZeropsSessionOptional();
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
  const changesAtom = useMemo(
    () =>
      Atom.make((get) => {
        const mounted = get(accountReadsAtom);
        if (
          groupId === undefined ||
          mounted === null ||
          mounted.data !== data ||
          mounted.orgId !== orgId
        )
          return undefined;
        return get(shownHqAppChangesAtom)[groupId];
      }),
    [groupId, data, orgId],
  );
  const changes = useAtomValue(changesAtom);
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const person = useHqPersonNames(orgId ?? undefined);
  return { changes, hqLive, person };
}
