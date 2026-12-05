/** Mate-wide copies demanded by the Sites and review surfaces. */
import { useAtomValue } from "@effect/atom-react";
import { mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useAccountEnvironments } from "./accountEnvironments";
import { zeropsFeeds } from "./feeds";
import { zeropsMatesAtom } from "./useZeropsMates";

export type MateLeasesRead = ReturnType<typeof mateCopiesRead>;

export type MatesLeases = Readonly<Record<string, MateLeasesRead | undefined>>;

const mateSourcesAtom = Atom.family((key: string) => {
  const projects = JSON.parse(key) as ReadonlyArray<string>;
  return Atom.make((get) => {
    const directory = [...get(zeropsMatesAtom)];
    return projects.flatMap((projectId) => {
      const matches = directory.filter(([, mate]) => mate?.projectId === projectId);
      return matches.length === 1 ? [[projectId, matches[0]![0]] as const] : [];
    });
  }).pipe(Atom.withEquality(sameValue));
});

const matesLeasesAtom = Atom.family((key: string) =>
  Atom.make((get): MatesLeases =>
    Object.fromEntries(
      get(mateSourcesAtom(key)).map(([projectId, environmentId]) => [
        projectId,
        mateCopiesRead(get(zeropsFeeds.copies(environmentId))),
      ]),
    ),
  ).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:sites-leases")),
);

export function useMatesLeases(mates: ReadonlyArray<{ readonly projectId: string }>): MatesLeases {
  const key = JSON.stringify(mates.map(({ projectId }) => projectId));
  const environments = useAccountEnvironments();
  const sources = useAtomValue(mateSourcesAtom(key));
  // The copy feed follows a Mate's session. Readers such as Sites can open from outside chat.
  useEffect(() => {
    if (environments === null) return;
    const releases = sources.map(([, environmentId]) => environments.hold(environmentId));
    return () => {
      for (const release of releases) release();
    };
  }, [environments, sources]);
  return useAtomValue(matesLeasesAtom(key));
}
