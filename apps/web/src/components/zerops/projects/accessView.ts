/**
 * An application's access view (`access.columns`): a column for each of its Mates as the Mate door
 * lists them (`accessMates`), whatever kind HQ places it as, named by its row; then each of its
 * stages and productions. It imports nothing: the Mates come from the door, the places from HQ's
 * structure.
 */
export function appAccessProjects<
  Place extends { readonly projectId: string; readonly kind: string },
>(input: {
  readonly mates: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
  readonly places: ReadonlyArray<Place>;
}): ReadonlyArray<
  | {
      readonly projectId: string;
      readonly kind: "mate";
      readonly mate: true;
      readonly name: string;
    }
  | (Place & { readonly mate: false })
> {
  const mates = new Set(input.mates.map(({ projectId }) => projectId));
  return [
    ...input.mates.map(({ projectId, name }) => ({
      projectId,
      kind: "mate" as const,
      mate: true as const,
      name,
    })),
    ...input.places.flatMap((place) =>
      mates.has(place.projectId) || (place.kind !== "stage" && place.kind !== "production")
        ? []
        : [{ ...place, mate: false as const }],
    ),
  ];
}
