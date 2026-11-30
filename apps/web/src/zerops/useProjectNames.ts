/**
 * A project's name as it is typed (`projectNameCheck`), read against the applications HQ's
 * navigation lists for the organization in view: New project, Rename and Move ask the one check.
 */
import { useAtomValue } from "@effect/atom-react";
import { projectNameCheck, type ProjectNameCheck } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { menuTreeAtom } from "./menuRows";
import { useChangeOffers } from "./useChangeOffers";
import { useHqStructure } from "./useHqOffers";

export interface ProjectNames {
  readonly check: (name: string) => ProjectNameCheck;
  /** Whether the reader is offered an application's code, so its name's holder is a link to it. */
  readonly opensKeptCode: (appId: string) => boolean;
}

/** `renaming`: the application being renamed, whose own name is free to it. */
export function useProjectNames(renaming?: string): ProjectNames {
  const structure = useHqStructure();
  const { groups } = useAtomValue(menuTreeAtom);
  const offers = useChangeOffers();
  return useMemo(() => {
    const apps = structure?.apps;
    const drawn = new Set([
      ...groups.map((group) => group.id),
      // Another person's Chief stands in no group of the menu, and is not without a Mate: only an
      // application HQ places nothing in is said to have none.
      ...(apps ?? []).flatMap((app) =>
        app.projects.length +
          (app.births?.length ?? 0) +
          (app.environments?.length ?? 0) +
          (app.hiddenEnvironments?.length ?? 0) +
          (app.contents?.deletingProjectIds.length ?? 0) >
        0
          ? [app.id]
          : [],
      ),
    ]);
    return {
      check: (name) => projectNameCheck({ name, apps, renaming, drawn }),
      opensKeptCode: (appId) => offers(appId)?.read === true,
    };
  }, [structure, groups, offers, renaming]);
}
