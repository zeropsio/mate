/** An application's releases older than the newest ten, as a list or one release's sheet asks for them. */
import {
  olderReleases,
  type OlderReleases,
  type OlderReleasesAsk,
} from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountDataOptional, useProjection } from "./accountData";

/** What ran before all that a list holds: more to ask for, on its way, or a read that failed. */
export type PlaceRunsOlder =
  | { readonly kind: "more"; readonly onShow: () => void }
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly onAgain: () => void };

const NONE = Atom.make<OlderReleases>({ releases: [], rest: { kind: "end" } });
const NO_PAGES: ReadonlyArray<string> = [];

/** What `ask` names, its pages held while drawn; `again` reads the failed ones once more. */
export function useOlderReleases(
  groupId: string,
  ask: OlderReleasesAsk | undefined,
): OlderReleases & { readonly again: (() => void) | undefined } {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const read = useProjection(
    olderReleases,
    useMemo(
      () => (orgId === null || ask === undefined ? null : { orgId, appId: groupId, ask }),
      [ask, groupId, orgId],
    ),
    NONE,
  );
  const { rest } = read;
  return {
    ...read,
    again:
      rest.kind !== "failed"
        ? undefined
        : () => {
            for (const ownerId of rest.owners)
              account?.retryDetail({ family: "hqLiveWork", ownerId });
          },
  };
}

/** A Production's list past its newest ten: what its flow reads (`ask`), and what stands under it. */
export function useOlderReleasesList(groupId: string): {
  readonly ask: OlderReleasesAsk | undefined;
  readonly older: PlaceRunsOlder | undefined;
} {
  const [asked, setAsked] = useState({ groupId, after: NO_PAGES });
  const after = asked.groupId === groupId ? asked.after : NO_PAGES;
  const ask = useMemo(() => ({ after }), [after]);
  const { rest, again } = useOlderReleases(groupId, ask);
  const showAfter = (last: string) => () => setAsked({ groupId, after: [...after, last] });
  return {
    ask: after.length === 0 ? undefined : ask,
    older:
      rest.kind === "end"
        ? undefined
        : rest.kind === "failed"
          ? { kind: "failed", onAgain: () => again?.() }
          : rest.kind === "more"
            ? { kind: "more", onShow: showAfter(rest.after) }
            : { kind: "reading" },
  };
}
