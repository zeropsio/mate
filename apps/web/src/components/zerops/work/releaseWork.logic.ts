import type { AppWorkRow } from "@t3tools/client-runtime/data";

export interface ReleaseWork {
  readonly work?: AppWorkRow | undefined;
  readonly mate?: string | undefined;
}

export const RELEASE_WORK_FOLD = 5;

/** Group only by the person HQ names as the holder or as the holding Mate's owner. */
export function releaseWorkGroups<Row extends ReleaseWork>(
  rows: ReadonlyArray<Row>,
  viewerId: string | undefined,
) {
  const people = Map.groupBy(rows, ({ work }) =>
    work?.holder?.kind === "person" ? work.holder.id : work?.holderOwnerId,
  );
  if (people.size === 1 && people.has(undefined)) return [];
  return [...people.entries()]
    .map(([id, carries]) => {
      const mine = carries.some(({ work }) =>
        work?.holder?.kind === "person" ? work.holder.id === viewerId : work?.holderIsMine === true,
      );
      const name = carries
        .map(
          ({ work }) =>
            work?.holderOwner ?? (work?.holder?.kind === "person" ? work.holderName : undefined),
        )
        .find((name) => name !== undefined);
      const mates = new Set(
        carries.map(
          ({ work, mate }) => mate ?? (work?.holder?.kind === "mate" ? work.holderName : undefined),
        ),
      );
      const label = mine ? "Yours" : (name ?? "Other works");
      const singleMate =
        id !== undefined && mates.size === 1 ? mates.values().next().value : undefined;
      return {
        key: id ?? "",
        label: singleMate === undefined ? label : `${label} with ${singleMate}`,
        rows: carries,
        open: rows.length <= RELEASE_WORK_FOLD || mine,
        mine,
      };
    })
    .toSorted((left, right) => Number(right.mine) - Number(left.mine));
}

/** The release already lists all it carries. The first look needs only five titles per group. */
export function releaseWorkWindow<Row>(rows: ReadonlyArray<Row>, expanded: boolean) {
  const hidden = Math.max(0, rows.length - RELEASE_WORK_FOLD);
  return { rows: expanded ? rows : rows.slice(0, RELEASE_WORK_FOLD), hidden };
}
