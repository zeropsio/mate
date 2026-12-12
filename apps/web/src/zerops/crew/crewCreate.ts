/**
 * Create crew, as the proposal card and the Crew tab press it: the new crew's home written under
 * an id the Mate names, then applied there.
 *
 * The Mate writes a crew's home first and records the crew only at its Apply, which makes the crew
 * and starts its first run in one decision: a refused start refuses the Apply, and nothing is
 * recorded. So a Create whose Apply the Mate refused takes its home back (Remove crew, which the
 * Mate takes for a crew never made: its home goes, and the crewmates only it seated), and leaves no
 * crew on the Mate that never stood. An Apply the Mate never answered may have made the crew: its
 * home stays, for the crew's feed to say.
 */

/** How the Mate answered a new crew's Apply. */
export type CrewCreateApplied = "made" | "refused" | "unanswered";

/** The Mate's requests a Create makes, each failure already shown where the press came from. */
export interface CrewCreateRequests {
  /** Writes the new crew's home; the id the Mate named, or `null` where it wrote none. */
  readonly write: () => Promise<string | null>;
  readonly apply: (crewId: string) => Promise<CrewCreateApplied>;
  /** Removes a crew never made, with its home. */
  readonly remove: (crewId: string) => Promise<void>;
}

/** The crew made, by its id; `null` where none was. */
export async function createCrewOn(mate: CrewCreateRequests): Promise<string | null> {
  const made = await mate.write();
  if (made === null) return null;
  const applied = await mate.apply(made);
  if (applied === "made") return made;
  if (applied === "refused") await mate.remove(made);
  return null;
}
