import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";

import { statusWorkRows } from "./status.fixtures";

const people = [
  { person: "Anya", mate: "Finch", count: 6 },
  { person: "Dana", mate: "Wren", count: 9, mine: true },
  { person: "Lina", mate: "Kite", count: 3 },
  { person: "Tom", mate: "Robin", count: 2 },
];
const owners = people.flatMap((owner) => Array.from({ length: owner.count }, () => owner));

export const releaseManyRows: ReadonlyArray<ReviewReleaseRow> = statusWorkRows(20).map(
  (row, index) => {
    const owner = owners[index]!;
    const person = owner.person.toLowerCase();
    const mate = owner.mate.toLowerCase();
    return {
      key: row.key,
      title: row.title,
      work: {
        ...row,
        ask: null,
        busy: [],
        failed: [],
        state: "merged",
        holder: { kind: "mate", id: mate },
        holderName: owner.mate,
        holderIsMine: owner.mine === true,
        holderOwner: owner.person,
        holderOwnerId: person,
        mate,
      },
      change:
        row.change === null
          ? undefined
          : { repository: row.change.repo, number: row.change.number },
      mate: owner.mate,
      mateProjectId: mate,
      mergedAt: undefined,
      stage: "on-stage",
      sub: "",
    };
  },
);
