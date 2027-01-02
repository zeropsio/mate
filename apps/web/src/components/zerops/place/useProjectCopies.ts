/** Every running copy of a project a person opens: its Production, its Stages, its Mates' own apps. */
import { useAtomValue } from "@effect/atom-react";

import { useMineMates } from "~/zerops/mateScope";
import { menuTreeAtom } from "~/zerops/menuRows";

import { useWayPlaces } from "../workWay/useWayPlaces";

/** Production or a Stage, by its page's key. */
export interface PlaceCopy {
  readonly id: string;
  readonly name: string;
  readonly production: boolean;
  /** How it stands, in its row's words. */
  readonly stands: string | undefined;
}

export interface MateCopy {
  readonly projectId: string;
  /** Its own page's key. */
  readonly key: string;
  readonly name: string;
  readonly mine: boolean;
}

/** Production first, then each Stage; the person's Mates first, then their colleagues'. */
export function useProjectCopies(groupId: string): {
  readonly places: ReadonlyArray<PlaceCopy>;
  readonly mates: ReadonlyArray<MateCopy>;
} {
  const places = useWayPlaces(groupId).flatMap(({ kind, name, page, word }): PlaceCopy[] =>
    page === undefined ? [] : [{ id: page, name, production: kind === "production", stands: word }],
  );
  const mine = useMineMates();
  const mates = useAtomValue(menuTreeAtom)
    .groups.flatMap(({ id, members }) => (id === groupId ? members : []))
    .flatMap((member): MateCopy[] =>
      member.kind !== "mate" ||
      member.automated ||
      member.projectId === null ||
      member.birth !== null
        ? []
        : [
            {
              projectId: member.projectId,
              key: member.key,
              name: member.name,
              mine: mine?.includes(member.projectId) === true,
            },
          ],
    );
  return {
    places: [...places.filter((at) => at.production), ...places.filter((at) => !at.production)],
    mates: [...mates.filter((mate) => mate.mine), ...mates.filter((mate) => !mate.mine)],
  };
}
