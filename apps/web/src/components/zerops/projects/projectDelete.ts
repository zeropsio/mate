/** A project's Delete on Overview opens the shared project deletion page. */
import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import type { ProjectPress } from "@t3tools/client-runtime/data";

import type { ZeropsMenuEntry } from "../ZeropsProjectMenu";
import { projectDeleteOnOverview } from "./emptyApps.logic";

export function projectDeleteActions(input: {
  readonly group: Pick<CanonicalGroup, "groupId" | "name">;
  /** It holds no Mate, listed or coming, by the Mate door (`orgProjectMates`); undefined while unread. */
  readonly withoutMate: boolean | undefined;
  /** The one answer about its deletion: grey with its reason where held, gone where never theirs. */
  readonly press: ProjectPress;
  readonly openDeletion: () => void;
}): ReadonlyArray<ZeropsMenuEntry> {
  const { group } = input;
  const { press } = input;
  if (!projectDeleteOnOverview(input.withoutMate, press)) return [];
  const why = press.kind === "offered" ? press.note : press.why;
  return [
    {
      id: "delete-group",
      label: `Delete ${group.name}…`,
      variant: "destructive",
      ...(why === undefined ? {} : { why }),
      disabled: press.kind === "held",
      onSelect: input.openDeletion,
    },
  ];
}
