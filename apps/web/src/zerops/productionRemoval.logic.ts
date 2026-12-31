/**
 * What removing Production does, in its page's Remove row and the app's delete dialog
 * (`ZeropsDeleteDialog`): what goes with it, what stays, its row while HQ removes it, the name
 * typed and its one red press, as a Stage's dialog asks (Karel 12-20 14:10: one confirm per
 * dialog). Production asks its Zerops project's name where the
 * reader's list holds it: it is what serves the application's people.
 */
export const PRODUCTION_REMOVAL_WORDS = {
  /** Production's row on the project while HQ removes it. */
  removing: "Being removed",
} as const;

/** What removing a Stage or a Production another organization has does, on its row. */
export const MOVED_AWAY_REMOVAL_LINE = "It goes from this organization only";
/** And in its dialog, before what stays. */
export const MOVED_AWAY_REMOVAL_BODY =
  "This removes it from this organization. Nothing is deleted in the organization that has the project now.";

export function productionRemovalSaid(production: {
  /** Its Zerops project's name, where the reader's list holds it. */
  readonly project: string | undefined;
  /** HQ created its project and deletes it with Production (`deleteProjectOnRemoval`). */
  readonly deleteProject: boolean;
  /** Another organization has its project now: only its record here goes, and no name is typed. */
  readonly movedAway?: boolean;
}) {
  if (production.movedAway === true)
    return {
      line: MOVED_AWAY_REMOVAL_LINE,
      going: PRODUCTION_REMOVAL_WORDS.removing,
      name: "Production",
      words: {
        title: "Remove Production?",
        body: `${MOVED_AWAY_REMOVAL_BODY} Stages, the merged code and every change stay as they are.`,
        submit: "Remove Production",
        pending: "Removing…",
      },
    } as const;
  const project =
    production.project === undefined
      ? "Its Zerops project"
      : `Its Zerops project ${production.project}`;
  const goes = production.deleteProject
    ? `${project} goes from Zerops with its services and data, and what it serves goes offline at once. This can't be undone.`
    : `${project} stays in Zerops as it is and keeps serving; Mate stops releasing to it.`;
  return {
    line: production.deleteProject
      ? "Its services and their data go with it"
      : "Its services keep running on the Platform",
    // Its page's Remove row says the one word its head and its row on the project say (§1).
    going: PRODUCTION_REMOVAL_WORDS.removing,
    name: production.project ?? "Production",
    words: {
      title: "Remove Production?",
      body: `${goes} Stages, the merged code and every change stay as they are.`,
      submit: "Remove Production",
      pending: "Removing…",
    },
  } as const;
}
