/** Pure decisions for the New Mate dialog. */
import {
  buildCanonicalGroupTree,
  type CanonicalGroup,
  type ZeropsProject,
} from "@t3tools/client-runtime/zerops";
import type { HqStructure } from "@t3tools/client-runtime/zerops/hq";

/** The project the New Mate dialog adds to, with its environments the account lists. */
interface NewMateProject<T> {
  readonly group: CanonicalGroup;
  readonly environments: ReadonlyArray<{ readonly item: T }>;
}

/**
 * The project a Mate was asked for: the group the menu draws, else the application HQ lists that
 * has no member to draw. `undefined` for an id HQ does not list, or a structure not read yet.
 */
export function newMateProject<T extends { readonly project: ZeropsProject }>(
  appId: string,
  drawn: ReadonlyArray<{
    readonly group: CanonicalGroup;
    readonly environments: ReadonlyArray<{ readonly item: T | undefined }>;
  }>,
  structure: {
    readonly apps: ReadonlyArray<Pick<HqStructure["apps"][number], "id" | "name">>;
  } | null,
): NewMateProject<T> | undefined {
  const listed = structure?.apps.filter((app) => app.id === appId) ?? [];
  const found =
    drawn.find((candidate) => candidate.group.groupId === appId) ??
    buildCanonicalGroupTree<T>([], {
      apps: listed.map(({ id, name }) => ({ id, name })),
      order: "name",
    }).groups[0];
  if (found === undefined) return undefined;
  return {
    group: found.group,
    // Its members the account lists: an environment HQ records with no listed project has no Mate.
    environments: found.environments.flatMap(({ item }) => (item === undefined ? [] : [{ item }])),
  };
}
