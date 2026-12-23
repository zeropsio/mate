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

import { carriedWords, type ReleaseCommits } from "@t3tools/client-runtime/zerops/carriedWords";
import { isRecipeChange } from "@t3tools/client-runtime/zerops/projectFlow";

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

/** What waits for production, as the menu's release mark tells it (`releaseWaits`). */
export interface ReleaseWaiting {
  /** How many changes the release carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** What it carries where that is no change. */
  readonly commits?: ReleaseCommits;
  /** It waits for the project's first production, which Put live makes. */
  readonly first?: true;
}

/** The release mark's words: what waits for production, or for the first. */
export function releaseTagTip(release: ReleaseWaiting): string {
  const { count, commits } = release;
  // Before a first production a release may carry changes outside production's setup, uncounted.
  const what = carriedWords(count, commits);
  if (what === null)
    return release.first === true ? "Ready for the first production" : "Ready for production";
  const alone = count > 0 ? count === 1 : commits?.count === 1 && !commits.atLeast;
  const waits = `${what} ${alone ? "waits" : "wait"}`;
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
