/**
 * What the person may do with an application (`can`, `@t3tools/shared/hqOffers`), decided from
 * their live Zerops roles: its changes' verbs, a deploy asked again — or who releases where the
 * application's limit on who merges holds it — and each environment's deploy key. Drawn here, never decided; HQ decides the write again at the press, and answers at once
 * while it is away (`hqAwayAnswer`). Before the roles are read, none is known.
 */
import { useAtomValue } from "@effect/atom-react";
import { accountReadsAtom, pressRight, projectPress } from "@t3tools/client-runtime/data";
import { hqOfferWords, mergeLimitWords } from "@t3tools/client-runtime/zerops/hq";
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";
import { useCallback } from "react";

import { useHqStructure } from "./useHqOffers";
import { usePersonNames } from "./useZeropsMateOwners";

/**
 * The change offers of an application already listed in the structure. Its `can` record not read
 * yet (`undefined`: its structure or the person's Zerops facts awaited) leaves `read` unsaid; a
 * record that omits the verb is a settled no, drawn without a reason.
 */
export function changeOffers(can: HqOffers | undefined) {
  const read = hqOffer(can, "read_change");
  return {
    read: can === undefined ? undefined : read.kind === "allowed",
    comment: hqOffer(can, "comment_change").kind === "allowed",
    merge: hqOffer(can, "merge_change").kind === "allowed",
    why: { read: read.kind === "refused" ? hqOfferWords(read) : undefined },
  };
}

export function useChangeOffers() {
  const structure = useHqStructure();
  return useCallback(
    (appId: string) => {
      const app = structure?.apps.find((candidate) => candidate.id === appId);
      return app === undefined ? undefined : changeOffers(app.can);
    },
    [structure],
  );
}

/**
 * Whether an environment's deploy key is the person's to keep (HQ's `deploy_key`), by its
 * project's id; `undefined` while HQ has not said, or does not answer.
 */
export function useKeepDeployKeyOffer(): (projectId: string) => boolean | undefined {
  const structure = useHqStructure();
  return useCallback(
    (projectId) => {
      const environment = structure?.apps
        .flatMap((app) => app.environments ?? [])
        .find(
          (candidate) =>
            candidate.target.kind === "zerops" && candidate.target.projectId === projectId,
        );
      // Whose the key is to keep, whatever holds it this minute: HQ says that at the press.
      const right = pressRight(projectPress(environment, "deploy_key"));
      return right === "unknown" ? undefined : right === "yes";
    },
    [structure],
  );
}

/** A native environment's own deployment verdict, never a sibling project's grant. */
export function useEnvironmentDeployOffer(): (projectId: string) => boolean {
  const structure = useHqStructure();
  return useCallback(
    (projectId) => {
      const environment = structure?.apps
        .flatMap((app) => app.environments ?? [])
        .find((row) => row.target.kind === "zerops" && row.target.projectId === projectId);
      return hqOffer(environment?.can, "redeploy").kind === "allowed";
    },
    [structure],
  );
}

/**
 * Why a production's deploy asked again is held from the person where its application limits who
 * merges: the same people release, and the line says who, by name. `undefined` where it is
 * offered, or refused for any other reason (`useEnvironmentDeployOffer` then offers none).
 */
export function useEnvironmentDeployHeld(): (projectId: string) => string | undefined {
  const structure = useHqStructure();
  const nameOf = usePersonNames(useAtomValue(accountReadsAtom)?.organization?.organizationId);
  return useCallback(
    (projectId) => {
      for (const app of structure?.apps ?? []) {
        const environment = (app.environments ?? []).find(
          (row) => row.target.kind === "zerops" && row.target.projectId === projectId,
        );
        if (environment === undefined) continue;
        const offer = hqOffer(environment.can, "redeploy");
        return offer.kind === "refused" && offer.reason === "not_app_merger"
          ? mergeLimitWords(app.mergers?.people ?? [], nameOf, "release")
          : undefined;
      }
      return undefined;
    },
    [nameOf, structure],
  );
}
