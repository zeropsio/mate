/**
 * The organization's people for the creation harnesses' access sections (`NewProjectAccess`, as
 * the New project page and the add-Mate dialog draw it), and the section itself over them.
 */
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import { useMemo, useState, type ComponentProps } from "react";

import {
  draftChanged,
  draftChoose,
  draftNames,
  draftReach,
  draftView,
  type DraftInput,
} from "~/components/zerops/projects/accessDraft.logic";
import { NewMatePeople, type PeopleAnchor } from "~/components/zerops/projects/NewMatePeople";
import { NewProjectAccess } from "~/components/zerops/projects/NewProjectAccess";
import {
  ProjectAccessChips,
  type AccessHeld,
} from "~/components/zerops/projects/ProjectAccessChips";

/** Twenty-one people: you, sixteen admins, one developer, and three who reach no project. */
const PEOPLE = [
  ["me", "Mia Moss", "ADMIN"],
  ["ada", "Ada Lind", "ADMIN"],
  ["bo", "Bo Hale", "ADMIN"],
  ["cy", "Cyril Nord", "ADMIN"],
  ["di", "Dita Park", "ADMIN"],
  ["ed", "Edo Moon", "ADMIN"],
  ["fay", "Fay Linn", "ADMIN"],
  ["gus", "Gus Orr", "ADMIN"],
  ["hal", "Hal Pike", "ADMIN"],
  ["ivy", "Ivy Rowe", "ADMIN"],
  ["jo", "Jo Sand", "ADMIN"],
  ["kit", "Kit Tate", "ADMIN"],
  ["lu", "Lu Vale", "ADMIN"],
  ["mo", "Mo West", "ADMIN"],
  ["ned", "Ned Yoke", "ADMIN"],
  ["ola", "Ola Zorn", "ADMIN"],
  ["pia", "Pia Ames", "ADMIN"],
  ["rex", "Rex", "BASIC_USER"],
  ["sal", "Sal Quill", "NO_ACCESS"],
  ["kam", "Kamila Novak", "NO_ACCESS"],
  ["kar", "Karin Dvorak", "NO_ACCESS"],
] as const;
/** People whose names read alike: once shortened, or even whole. */
const NAMESAKES = [
  ["me", "Mia Moss", "ADMIN"],
  ["n1", "Marian Kovar", "ADMIN"],
  ["n2", "Marian Krause", "ADMIN"],
  ["n3", "Petra Holm", "ADMIN", "petra.holm@acme.test"],
  ["n4", "Petra Holm", "ADMIN", "petra@holmdesign.test"],
  ["n5", "Alexandra Papadopoulou", "ADMIN"],
  ["n6", "Alexandra Petrou", "ADMIN"],
  ["n7", "Ada Lind", "ADMIN"],
  ["n8", "Jan Berg", "NO_ACCESS", "jan.berg@acme.test"],
  ["n9", "Jan Berg", "NO_ACCESS", "berg@northlight.test"],
  ["n10", "Jan Bergman", "NO_ACCESS", "jan.bergman@acme.test"],
] as const;
const membersOf = (
  people: ReadonlyArray<readonly [id: string, fullName: string, roleCode: string, email?: string]>,
) =>
  people.map(([id, fullName, roleCode, email]) => ({
    id: `cu-${id}`,
    status: "ACTIVE",
    roleCode,
    user: { id: `u-${id}`, fullName, ...(email === undefined ? {} : { email }) },
  }));
const ALL = membersOf(PEOPLE);
const ALIKE = membersOf(NAMESAKES);
const DRAFT: Omit<DraftInput, "list" | "members"> = {
  kind: "mate",
  pictures: {},
  creator: { membershipId: "cu-me", userId: "u-me" },
};

/** *Project access* as the host draws it on the page (`NewProjectAccess`), from the fixtures. */
export function HarnessAccess({
  label = "Who gets access to this project",
  shut,
  initial = [],
  held,
  chips = false,
  names = false,
  look,
  alike = false,
}: {
  readonly label?: string;
  /** The section shut: its one line (`ProjectAccessDraft`'s `line`). */
  readonly shut?: boolean | undefined;
  /** What was changed when it opens. */
  readonly initial?: ReadonlyArray<AccessChange>;
  /** What was chosen, held by the form (`AccessHeld`), as the page's own section takes it. */
  readonly held?: AccessHeld | undefined;
  /** The people alone, under a heading of the form's own (`ProjectAccessDraft`'s `chips`). */
  readonly chips?: boolean;
  /** How many open it and the first few by name (`ProjectAccessDraft`'s `names`). */
  readonly names?: boolean;
  /** A press over the card that changes it (`ProjectAccessDraft`'s Mate and line). */
  readonly look?: { readonly mate: string; readonly anchor: PeopleAnchor };
  /** An organization where some names read alike. */
  readonly alike?: boolean;
}) {
  const members = alike ? ALIKE : ALL;
  const [own, setOwn] = useState<ReadonlyArray<AccessChange>>(initial);
  const changes = held === undefined || held.chosen.length === 0 ? own : held.chosen;
  const choose = held?.choose ?? setOwn;
  const view = useMemo(
    () =>
      draftView({
        ...DRAFT,
        members: { known: true, status: "ready", refused: false, list: members },
        list: draftChanged([], changes),
      }),
    [changes, members],
  );
  if (shut) return draftReach(view, "Acme s.r.o.");
  if (names) return draftNames(view);
  if (chips)
    return (
      <ProjectAccessChips
        heading={false}
        label={label}
        onAdd={noChange}
        onChoose={noChange}
        view={view}
      />
    );
  const edits: Pick<ComponentProps<typeof NewMatePeople>, "onAdd" | "onChoose"> = {
    onAdd: (picks) =>
      choose(
        picks.reduce(
          (next, { candidate, level }) =>
            draftChoose(next, [], members, candidate.clientUserId, level),
          changes,
        ),
      ),
    onChoose: (person, choice) => {
      const change = person.change;
      if (change === null) return;
      choose(
        draftChoose(
          changes,
          [],
          members,
          change.clientUserId,
          choice === "withdraw" ? "remove" : choice,
        ),
      );
    },
  };
  if (look !== undefined)
    return <NewMatePeople {...look} {...edits} organization="Acme s.r.o." view={view} />;
  return <NewProjectAccess {...edits} label={label} view={view} />;
}

const noChange = () => undefined;
